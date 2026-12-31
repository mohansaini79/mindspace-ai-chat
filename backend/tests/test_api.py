from types import SimpleNamespace

import mongomock
import pytest

from app import create_app


class FakeCompletions:
    def __init__(self):
        self.calls = []
        self.fail = False

    def create(self, **kwargs):
        self.calls.append(kwargs)
        if self.fail:
            raise RuntimeError("provider unavailable")
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content="Answer " + str(len(self.calls))))])


@pytest.fixture
def setup():
    completions = FakeCompletions()
    groq = SimpleNamespace(chat=SimpleNamespace(completions=completions))

    def verify(token, _request, _client_id):
        if token == "bad":
            raise ValueError()
        return {"iss": "https://accounts.google.com", "sub": token,
                "email": token + "@example.com", "email_verified": True, "name": token}

    # mongomock has no sessions. The opt-in Atlas test exercises real transactions.
    app = create_app({"TESTING": True, "TEST_TRANSACTION": lambda operation: operation(None), "MONGODB_URI": "mongodb://unused",
                      "MONGODB_DB": "test", "MONGO_CLIENT": mongomock.MongoClient(tz_aware=True),
                      "GOOGLE_CLIENT_ID": "client", "JWT_SECRET_KEY": "a" * 40,
                      "GROQ_API_KEY": "test", "GROQ_CLIENT": groq,
                      "GOOGLE_TOKEN_VERIFIER": verify})
    return app.test_client(), completions, app.extensions["chat_db"]


def login(client, identity="alice"):
    response = client.post("/api/auth/google", json={"credential": identity})
    assert response.status_code == 200
    return {"Authorization": "Bearer " + response.json["token"]}


def create(client, headers):
    response = client.post("/api/conversations", headers=headers, json={"persona": "general"})
    assert response.status_code == 201
    return response.json["conversation"]["id"]


def test_auth_validation_and_user_isolation(setup):
    client, _, _ = setup
    assert client.get("/api/conversations").status_code == 401
    assert client.post("/api/auth/google", json={"credential": "bad"}).status_code == 401
    alice = login(client)
    bob = login(client, "bob")
    cid = create(client, alice)
    assert client.get("/api/conversations/" + cid, headers=bob).status_code == 404
    assert client.patch("/api/conversations/" + cid, headers=bob, json={"title": "stolen"}).status_code == 404
    assert client.delete("/api/conversations/" + cid, headers=bob).status_code == 404
    assert client.post("/api/conversations/" + cid + "/messages", headers=bob, json={"content": "x"}).status_code == 404
    assert client.post("/api/conversations/" + cid + "/regenerate", headers=bob, json={}).status_code == 404


def test_chat_context_search_persona_and_regenerate(setup):
    client, completions, db = setup
    headers = login(client)
    cid = create(client, headers)
    url = "/api/conversations/" + cid
    assert client.post(url + "/messages", headers=headers, json={"content": "hello", "persona": "coding"}).status_code == 200
    assert client.post(url + "/messages", headers=headers, json={"content": "second", "persona": "study"}).status_code == 200
    messages = completions.calls[-1]["messages"]
    assert len(messages) == 4
    assert messages[1:] == [{"role": "user", "content": "hello"}, {"role": "assistant", "content": "Answer 1"}, {"role": "user", "content": "second"}]
    assert "tutor" in messages[0]["content"]
    assert client.get("/api/conversations?q=second", headers=headers).json["conversations"][0]["id"] == cid
    assert client.patch(url, headers=headers, json={"title": "Renamed"}).json["conversation"]["title"] == "Renamed"
    response = client.post(url + "/regenerate", headers=headers, json={"persona": "creative"})
    assert response.status_code == 200
    assert response.json["assistant_message"]["content"] == "Answer 3"
    assert len(client.get(url, headers=headers).json["messages"]) == 4
    assert client.delete(url, headers=headers).status_code == 204
    assert db.messages.count_documents({}) == 0


def test_provider_failure_does_not_save_or_discard_messages(setup):
    client, completions, _ = setup
    headers = login(client)
    cid = create(client, headers)
    url = "/api/conversations/" + cid
    completions.fail = True
    assert client.post(url + "/messages", headers=headers, json={"content": "hello"}).status_code == 502
    assert client.get(url, headers=headers).json["messages"] == []
    completions.fail = False
    assert client.post(url + "/messages", headers=headers, json={"content": "hello"}).status_code == 200
    completions.fail = True
    assert client.post(url + "/regenerate", headers=headers, json={}).status_code == 502
    assert len(client.get(url, headers=headers).json["messages"]) == 2


def test_validation_and_lease(setup):
    client, _, db = setup
    headers = login(client)
    cid = create(client, headers)
    url = "/api/conversations/" + cid
    assert client.patch(url, headers=headers, json={"persona": "unknown"}).status_code == 400
    assert client.post(url + "/messages", headers=headers, json={"content": " "}).status_code == 400
    assert client.post(url + "/regenerate", headers=headers, json={}).status_code == 409
    db.conversations.update_one({}, {"$set": {"generation_lock": "held"}})
    assert client.post(url + "/messages", headers=headers, json={"content": "hello"}).status_code == 409


def test_bootstrap_token_expiration_and_cors(setup):
    from datetime import timedelta
    from flask_jwt_extended import create_access_token

    client, _, _ = setup
    bootstrap = client.get("/api/bootstrap", headers={"Origin": "http://localhost:5173"})
    assert set(bootstrap.json) == {"ready", "google_client_id", "personas"}
    assert len(bootstrap.json["personas"]) == 5
    assert all("prompt" not in persona for persona in bootstrap.json["personas"])
    assert bootstrap.headers["Access-Control-Allow-Origin"] == "http://localhost:5173"
    blocked = client.get("/api/bootstrap", headers={"Origin": "https://another.example"})
    assert "Access-Control-Allow-Origin" not in blocked.headers
    with client.application.app_context():
        expired = create_access_token(identity="expired", expires_delta=timedelta(minutes=-1))
    response = client.get("/api/auth/me", headers={"Authorization": "Bearer " + expired})
    assert response.status_code == 401 and response.json["error"]["code"] == "token_expired"


def test_local_setup_never_exposes_private_routes(monkeypatch):
    from app.config import Config
    from app.local import local_app

    monkeypatch.setattr(Config, "MONGODB_URI", "")
    client = local_app().test_client()
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/ready").status_code == 503
    assert "MONGODB_URI" in client.get("/api/bootstrap").json["missing"]
    assert client.get("/api/conversations").status_code == 503
    assert client.post("/api/auth/google", json={"credential": "sample"}).status_code == 503
    with pytest.raises(RuntimeError, match="MONGODB_URI"):
        create_app()


def test_lost_generation_lease_rejects_stale_answer(setup):
    client, completions, db = setup
    headers = login(client)
    url = "/api/conversations/" + create(client, headers)
    original = completions.create

    def change_lock(**kwargs):
        db.conversations.update_one({}, {"$set": {"generation_lock": "another-worker"}})
        return original(**kwargs)

    completions.create = change_lock
    response = client.post(url + "/messages", headers=headers, json={"content": "message"})
    assert response.status_code == 409
    assert db.messages.count_documents({}) == 0
    assert db.conversations.find_one()["generation_lock"] == "another-worker"


def test_viva_requires_three_answers_and_preserves_progress(setup):
    client, ai, _ = setup
    owner = login(client)
    intruder = login(client, "another")
    response = client.post("/api/conversations", headers=owner, json={"mode": "viva"})
    assert response.status_code == 201
    doc = response.json["conversation"]
    assert doc["viva_step"] == 0 and doc["persona"] == "interview"
    path = "/api/conversations/" + doc["id"]
    assert client.patch(path, headers=owner, json={"persona": "coding"}).status_code == 400
    assert client.post(path + "/messages", headers=intruder, json={"content": "x"}).status_code == 404
    for index, content in enumerate(("A library catalogue", "It uses a REST API",
                                     "I added an index", "I tested duplicates"), 1):
        response = client.post(path + "/messages", headers=owner, json={"content": content})
        assert response.status_code == 200
        assert response.json["conversation"]["viva_step"] == index
        expected = f"question {index} of 3" if index < 4 else "revision sheet"
        assert expected in ai.calls[-1]["messages"][0]["content"]
        saved = client.get(path, headers=owner).json
        assert saved["conversation"]["viva_step"] == index
        assert len(saved["messages"]) == index * 2
        if index == 2:
            ai.fail = True
            assert client.post(path + "/messages", headers=owner, json={"content": "test"}).status_code == 502
            ai.fail = False
            assert client.get(path, headers=owner).json["conversation"]["viva_step"] == 2
            assert client.post(path + "/regenerate", headers=owner, json={}).status_code == 200
            assert expected in ai.calls[-1]["messages"][0]["content"]
    closed = client.post(path + "/messages", headers=owner, json={"content": "extra answer"})
    assert closed.status_code == 409 and closed.json["error"]["code"] == "viva_complete"
    assert client.post(path + "/regenerate", headers=owner, json={}).status_code == 200
    assert "revision sheet" in ai.calls[-1]["messages"][0]["content"]
    assert len(client.get(path, headers=owner).json["messages"]) == 8
