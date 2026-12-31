"""Atomic Atlas writes. A retry must never trigger another Groq request."""
from datetime import datetime, timezone

from pymongo import ReturnDocument


class LeaseLost(Exception):
    """Another request changed this chat before this operation could commit."""


class ChatStore:
    def __init__(self, db, test_transaction=None):
        self.db = db
        self.test_transaction = test_transaction

    def transaction(self, callback):
        if self.test_transaction:
            return self.test_transaction(callback)
        with self.db.client.start_session() as session:
            return session.with_transaction(callback)

    @staticmethod
    def locked(doc, owner, token):
        return {"_id": doc["_id"], "user_id": owner, "generation_lock": token,
                "lock_until": {"$gt": datetime.now(timezone.utc)}}

    def save(self, doc, owner, token, changes, *, pair=None, replacement=None):
        def persist(session):
            updated = self.db.conversations.find_one_and_update(
                self.locked(doc, owner, token), {"$set": changes},
                return_document=ReturnDocument.AFTER, session=session)
            if updated is None:
                raise LeaseLost()
            if pair:
                self.db.messages.insert_many(pair, session=session)
            else:
                result = self.db.messages.update_one(
                    {"_id": replacement["_id"], "conversation_id": doc["_id"], "role": "assistant"},
                    {"$set": {"content": replacement["content"], "persona": replacement["persona"]}},
                    session=session)
                if result.matched_count != 1:
                    raise LeaseLost()
            return updated

        return self.transaction(persist)

    def delete(self, doc, owner, token):
        def remove(session):
            result = self.db.conversations.delete_one(self.locked(doc, owner, token), session=session)
            if result.deleted_count != 1:
                raise LeaseLost()
            self.db.messages.delete_many({"conversation_id": doc["_id"]}, session=session)

        self.transaction(remove)
