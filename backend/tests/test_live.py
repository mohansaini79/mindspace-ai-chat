"""Opt-in API integration check with real Atlas and Groq, plus a test-only identity."""
import os
import secrets
from uuid import uuid4

import pytest

from app import create_app


@pytest.mark.skipif(not os.getenv("TEST_MONGODB_URI") or os.getenv("RUN_LIVE_CHAT") != "1",
                    reason="Explicit opt-in required for billable Groq requests")
def test_live_exchange():
    def test_identity(subject, _transport, _audience):
        return {"iss": "https://accounts.google.com", "sub": subject, "email_verified": True,
                "name": "Test", "email": subject + "@example.invalid"}

    db_name = "msc_" + uuid4().hex
    app = create_app({"TESTING": True, "MONGODB_URI": os.environ["TEST_MONGODB_URI"],
                      "MONGODB_DB": db_name, "GOOGLE_TOKEN_VERIFIER": test_identity,
                      "JWT_SECRET_KEY": secrets.token_urlsafe(48)})
    db = app.extensions["chat_db"]
    client = app.test_client()

    def authenticate(name):
        result = client.post("/api/auth/google/callback", json={"credential": name})
        assert result.status_code == 200
        return {"Authorization": "Bearer " + result.json["token"]}

    try:
        first = authenticate("owner")
        other = authenticate("second")
        assert client.get("/api/auth/me", headers=first).status_code == 200
        result = client.post("/api/conversations", headers=first, json={"persona": "general"})
        assert result.status_code == 201
        path = "/api/conversations/" + result.json["conversation"]["id"]
        label = "ORCHID-" + uuid4().hex[:5].upper()
        result = client.post(path + "/messages", headers=first, json={
            "content": "Remember the label " + label + ". Reply with just OK."})
        assert result.status_code == 200
        assert result.json["assistant_message"]["content"]
        result = client.post(path + "/messages", headers=first, json={
            "content": "Return only the exact label I gave you earlier.", "persona": "coding"})
        assert result.status_code == 200
        assert label in result.json["assistant_message"]["content"]
        assert result.json["conversation"]["persona"] == "coding"
        assert client.get(path, headers=other).status_code == 404
        assert not client.get("/api/conversations?q=" + label, headers=other).json["conversations"]
        assert client.patch(path, headers=first, json={"title": "Live check"}).status_code == 200
        assert client.get("/api/conversations?q=" + label, headers=first).json["conversations"]
        result = client.post(path + "/regenerate", headers=first, json={"persona": "general"})
        assert result.status_code == 200
        saved = client.get(path, headers=first).json
        assert saved["conversation"]["title"] == "Live check"
        assert len(saved["messages"]) == 4
        assert saved["messages"][-1]["content"] == result.json["assistant_message"]["content"]
        assert client.delete(path, headers=first).status_code == 204
        assert db.messages.count_documents({}) == db.conversations.count_documents({}) == 0
        viva = client.post("/api/conversations", headers=first, json={"mode": "viva"})
        assert viva.status_code == 201
        viva_url = "/api/conversations/" + viva.json["conversation"]["id"]
        for step, answer in enumerate((
            "My campus library app tracks book loans using React, Flask and MongoDB.",
            "React sends a POST request to Flask. Flask stores the loan with the user ID.",
            "A compound index speeds up the lookup at the cost of extra writes.",
            "I test concurrent checkouts and verify only one succeeds.",
        ), 1):
            turn = client.post(viva_url + "/messages", headers=first, json={"content": answer})
            assert turn.status_code == 200
            assert turn.json["conversation"]["viva_step"] == step
            text = turn.json["assistant_message"]["content"].lower()
            if step < 4:
                assert "question" in text and f"{step}/3" in text
            else:
                assert "what worked" in text and "next practice" in text
        assert len(client.get(viva_url, headers=first).json["messages"]) == 8
        assert client.get(viva_url, headers=other).status_code == 404
    finally:
        if db.name == db_name:
            db.client.drop_database(db_name)
        db.client.close()
