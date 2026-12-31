"""JSON responses, authenticated identity and input parsing."""
from datetime import datetime, timezone

from bson import ObjectId
from bson.errors import InvalidId
from flask import jsonify, request
from flask_jwt_extended import get_jwt_identity


def utcnow():
    return datetime.now(timezone.utc)


def as_id(value):
    if not isinstance(value, str):
        return None
    try:
        return ObjectId(value)
    except (InvalidId, TypeError):
        return None


def iso(value):
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.isoformat()


def owner():
    return as_id(get_jwt_identity())


def conversation_json(doc):
    return {
        "id": str(doc["_id"]), "title": doc["title"], "persona": doc["persona"],
        "created_at": iso(doc["created_at"]), "updated_at": iso(doc["updated_at"]),
        "mode": doc.get("mode", "chat"), "viva_step": doc.get("viva_step", 0),
    }


def message_json(doc):
    return {
        "id": str(doc["_id"]), "role": doc["role"], "content": doc["content"],
        "persona": doc.get("persona"), "created_at": iso(doc["created_at"]),
    }


def user_json(doc):
    return {"id": str(doc["_id"]), "name": doc["name"], "email": doc["email"],
            "picture": doc.get("picture", "")}


def error(message, status=400, code="invalid_request"):
    return jsonify(error={"code": code, "message": message}), status


def body():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else None
