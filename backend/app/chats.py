"""Owner-scoped REST endpoints. Every mutation starts with a verified JWT."""
import re
import uuid
from datetime import timedelta

from flask import jsonify, request
from flask_jwt_extended import jwt_required
from pymongo import ASCENDING, DESCENDING, ReturnDocument

from .ai import completion, recent_context
from .common import as_id, body, conversation_json, error, message_json, owner, utcnow
from .personas import PERSONAS, public_personas
from .storage import LeaseLost
from .viva import FINAL_STEP, is_viva


def register_chats(app, db, store):
    def owned_conversation(conversation_id):
        cid = as_id(conversation_id)
        if cid is None or owner() is None:
            return None
        return db.conversations.find_one({"_id": cid, "user_id": owner()})

    def persona_id(value):
        return value if isinstance(value, str) and value in PERSONAS else None

    # A short-lived per-conversation lease prevents concurrent sends/regenerations
    # from interleaving their context and writes, including across web workers.
    def acquire(doc):
        now = utcnow()
        lock = uuid.uuid4().hex
        result = db.conversations.find_one_and_update(
            {"_id": doc["_id"], "user_id": owner(), "updated_at": doc["updated_at"],
             "$or": [{"generation_lock": {"$exists": False}}, {"lock_until": {"$lt": now}}]},
            {"$set": {"generation_lock": lock, "lock_until": now + timedelta(seconds=120)}},
            return_document=ReturnDocument.AFTER)
        return lock if result else None

    def release(doc, lock):
        db.conversations.update_one({"_id": doc["_id"], "user_id": owner(), "generation_lock": lock},
                                    {"$unset": {"generation_lock": "", "lock_until": ""}})

    @app.get("/api/personas")
    @jwt_required()
    def personas():
        return jsonify(personas=public_personas())

    @app.get("/api/conversations")
    @jwt_required()
    def list_conversations():
        query = {"user_id": owner()}
        search = request.args.get("q", "").strip()
        if len(search) > 100:
            return error("Search must be at most 100 characters.")
        if search:
            # Escape the text so a search term cannot become an expensive regex.
            expression = re.compile(re.escape(search), re.IGNORECASE)
            ids = [item["_id"] for item in db.conversations.find({"user_id": owner()}, {"_id": 1})]
            matched = db.messages.distinct("conversation_id", {"conversation_id": {"$in": ids}, "content": expression})
            query["$or"] = [{"title": expression}, {"_id": {"$in": matched}}]
        docs = db.conversations.find(query).sort("updated_at", DESCENDING).limit(200)
        return jsonify(conversations=[conversation_json(doc) for doc in docs])

    @app.post("/api/conversations")
    @jwt_required()
    def create_conversation():
        data = body()
        if data is None:
            return error("A JSON object is required.")
        mode = data.get("mode", "chat")
        if mode not in ("chat", "viva"):
            return error("Choose a valid conversation mode.")
        persona = "interview" if mode == "viva" else persona_id(data.get("persona", "general"))
        if not persona:
            return error("Choose a valid persona.")
        now = utcnow()
        doc = {"user_id": owner(), "title": "New conversation", "persona": persona,
               "created_at": now, "updated_at": now}
        if mode == "viva":
            doc.update(mode="viva", viva_step=0)
        db.conversations.insert_one(doc)
        return jsonify(conversation=conversation_json(doc)), 201

    @app.get("/api/conversations/<conversation_id>")
    @jwt_required()
    def get_conversation(conversation_id):
        doc = owned_conversation(conversation_id)
        if not doc:
            return error("Conversation not found.", 404, "not_found")
        messages = db.messages.find({"conversation_id": doc["_id"]}).sort([("created_at", ASCENDING), ("_id", ASCENDING)])
        return jsonify(conversation=conversation_json(doc), messages=[message_json(item) for item in messages])

    @app.patch("/api/conversations/<conversation_id>")
    @jwt_required()
    def update_conversation(conversation_id):
        doc = owned_conversation(conversation_id)
        if not doc:
            return error("Conversation not found.", 404, "not_found")
        data = body()
        if not data or not set(data).issubset({"title", "persona"}):
            return error("Provide a title or persona.")
        changes = {"updated_at": utcnow()}
        if "title" in data:
            title = data["title"]
            if not isinstance(title, str) or not 1 <= len(title.strip()) <= 120:
                return error("Title must be between 1 and 120 characters.")
            changes["title"] = title.strip()
        if "persona" in data:
            if is_viva(doc) and data["persona"] != "interview":
                return error("Viva Lab uses Interview Coach. Start a regular chat to switch.")
            if not persona_id(data["persona"]):
                return error("Choose a valid persona.")
            changes["persona"] = data["persona"]
        doc = db.conversations.find_one_and_update(
            {"_id": doc["_id"], "user_id": owner(),
             "$or": [{"generation_lock": {"$exists": False}}, {"lock_until": {"$lt": utcnow()}}]},
            {"$set": changes}, return_document=ReturnDocument.AFTER)
        if not doc:
            raise LeaseLost()
        return jsonify(conversation=conversation_json(doc))

    @app.delete("/api/conversations/<conversation_id>")
    @jwt_required()
    def delete_conversation(conversation_id):
        doc = owned_conversation(conversation_id)
        if not doc:
            return error("Conversation not found.", 404, "not_found")
        lock = acquire(doc)
        if not lock:
            return error("This conversation is busy. Please try again.", 409, "conversation_busy")
        try:
            store.delete(doc, owner(), lock)
            return "", 204
        finally:
            release(doc, lock)

    @app.post("/api/conversations/<conversation_id>/messages")
    @jwt_required()
    def send_message(conversation_id):
        doc = owned_conversation(conversation_id)
        if not doc:
            return error("Conversation not found.", 404, "not_found")
        data = body()
        if is_viva(doc) and doc["viva_step"] >= FINAL_STEP:
            return error("This viva is complete. Start a new round to practise again.", 409, "viva_complete")
        content = data.get("content") if data else None
        if not isinstance(content, str) or not 1 <= len(content.strip()) <= 12000:
            return error("Message must be between 1 and 12000 characters.")
        persona = persona_id(data.get("persona", doc["persona"]))
        if is_viva(doc) and persona != "interview":
            return error("Viva Lab uses Interview Coach.")
        if not persona:
            return error("Choose a valid persona.")
        lock = acquire(doc)
        if not lock:
            return error("This conversation is busy. Please try again.", 409, "conversation_busy")
        try:
            content = content.strip()
            context = recent_context(db, doc["_id"])
            answer = completion(context + [{"role": "user", "content": content}], persona, doc)
            if answer is None:
                return error("The AI service could not respond. Please try again.", 502, "ai_unavailable")
            now = utcnow()
            user_message = {"conversation_id": doc["_id"], "role": "user", "content": content,
                            "persona": persona, "created_at": now}
            assistant_message = {"conversation_id": doc["_id"], "role": "assistant", "content": answer,
                                 "persona": persona, "created_at": now}
            changes = {"updated_at": now, "persona": persona}
            if is_viva(doc):
                # The stage only advances in the same transaction as the new answer.
                changes["viva_step"] = doc["viva_step"] + 1
            if doc["title"] == "New conversation":
                changes["title"] = ("Viva · " if is_viva(doc) else "") + content[:60].strip()
            updated = store.save(doc, owner(), lock, changes, pair=[user_message, assistant_message])
            return jsonify(user_message=message_json(user_message), assistant_message=message_json(assistant_message),
                           conversation=conversation_json(updated))
        finally:
            release(doc, lock)

    @app.post("/api/conversations/<conversation_id>/regenerate")
    @jwt_required()
    def regenerate(conversation_id):
        doc = owned_conversation(conversation_id)
        if not doc:
            return error("Conversation not found.", 404, "not_found")
        data = body()
        if data is None:
            return error("A JSON object is required.")
        persona = persona_id(data.get("persona", doc["persona"]))
        if is_viva(doc) and persona != "interview":
            return error("Viva Lab uses Interview Coach.")
        if not persona:
            return error("Choose a valid persona.")
        lock = acquire(doc)
        if not lock:
            return error("This conversation is busy. Please try again.", 409, "conversation_busy")
        try:
            last = db.messages.find_one({"conversation_id": doc["_id"]},
                                        sort=[("created_at", DESCENDING), ("_id", DESCENDING)])
            if not last or last["role"] != "assistant":
                return error("There is no response to regenerate.", 409, "nothing_to_regenerate")
            answer = completion(recent_context(db, doc["_id"], last["_id"]), persona, doc, regenerate=True)
            if answer is None:
                return error("The AI service could not respond. Please try again.", 502, "ai_unavailable")
            last.update(content=answer, persona=persona)
            updated = store.save(doc, owner(), lock, {"persona": persona, "updated_at": utcnow()},
                                 replacement=last)
            return jsonify(assistant_message=message_json(last), conversation=conversation_json(updated))
        finally:
            release(doc, lock)
