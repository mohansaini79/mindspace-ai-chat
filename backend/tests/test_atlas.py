"""Optional real transaction check. Only touches uniquely named test collections."""
import os
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from bson import ObjectId
from pymongo import MongoClient
from pymongo.errors import BulkWriteError

from app.storage import ChatStore


@pytest.mark.skipif(not os.getenv("TEST_MONGODB_URI"), reason="Requires a test replica set or Atlas")
def test_rollback_and_atomic_delete():
    with MongoClient(os.environ["TEST_MONGODB_URI"], serverSelectionTimeoutMS=6000) as client:
        db = client["mst_" + uuid4().hex]
        try:
            store = ChatStore(db)
            doc = {"_id": ObjectId(), "user_id": ObjectId(), "generation_lock": "owned",
                   "lock_until": datetime.now(timezone.utc) + timedelta(minutes=2), "title": "Old"}
            db.conversations.insert_one(doc)
            db.messages.create_index("conversation_id")
            msg = {"_id": ObjectId(), "conversation_id": doc["_id"]}
            with pytest.raises(BulkWriteError) as failure:
                store.save(doc, doc["user_id"], "owned", {"title": "New"}, pair=[msg, dict(msg)])
            assert failure.value.details["writeErrors"][0]["code"] == 11000
            assert db.conversations.find_one()["title"] == "Old"
            assert db.messages.count_documents({}) == 0
            store.save(doc, doc["user_id"], "owned", {"title": "New"},
                       pair=[msg, {**msg, "_id": ObjectId()}])
            assert db.messages.count_documents({}) == 2
            store.delete(doc, doc["user_id"], "owned")
            assert db.conversations.count_documents({}) == db.messages.count_documents({}) == 0
        finally:
            client.drop_database(db.name)
