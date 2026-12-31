"""Application factory and shared infrastructure."""
from flask import Flask, jsonify
from flask_cors import CORS
from flask_jwt_extended import JWTManager
from pymongo import ASCENDING, DESCENDING, MongoClient
from pymongo.errors import PyMongoError
from werkzeug.exceptions import HTTPException, RequestEntityTooLarge

from .auth import register_auth
from .chats import register_chats
from .common import error
from .config import Config, missing_settings
from .personas import public_personas
from .storage import ChatStore, LeaseLost


def create_app(test_config=None):
    app = Flask(__name__)
    app.config.from_object(Config)
    if test_config:
        app.config.update(test_config)
    missing = missing_settings(app.config)
    if missing:
        raise RuntimeError("Missing or invalid settings: " + ", ".join(missing))

    CORS(app, resources={r"/api/*": {"origins": [
        origin.strip() for origin in app.config["FRONTEND_ORIGIN"].split(",") if origin.strip()
    ]}}, allow_headers=["Content-Type", "Authorization"], methods=["GET", "POST", "PATCH", "DELETE"])
    jwt = JWTManager(app)
    client = app.config.get("MONGO_CLIENT") or MongoClient(
        app.config["MONGODB_URI"], serverSelectionTimeoutMS=5000, tz_aware=True)
    db = client[app.config["MONGODB_DB"]]
    app.extensions["chat_db"] = db
    store = ChatStore(db, app.config.get("TEST_TRANSACTION") if app.testing else None)

    @app.errorhandler(LeaseLost)
    def lease_lost(_):
        return error("Conversation changed. Reopen it and try again.", 409, "conversation_busy")

    # These compound indexes enforce identity uniqueness and efficient owner-scoped reads.
    db.users.create_index([("google_sub", ASCENDING)], unique=True)
    db.conversations.create_index([("user_id", ASCENDING), ("updated_at", DESCENDING)])
    db.messages.create_index([("conversation_id", ASCENDING), ("created_at", ASCENDING), ("_id", ASCENDING)])

    @jwt.unauthorized_loader
    def missing_token(_):
        return error("Please sign in to continue.", 401, "unauthorized")

    @jwt.invalid_token_loader
    def invalid_token(_):
        return error("Your session is invalid. Please sign in again.", 401, "unauthorized")

    @jwt.expired_token_loader
    def expired_token(_header, _payload):
        return error("Your session has expired. Please sign in again.", 401, "token_expired")

    @app.errorhandler(RequestEntityTooLarge)
    def too_large(_):
        return error("Request is too large.", 413, "request_too_large")

    @app.errorhandler(PyMongoError)
    def database_error(exc):
        app.logger.warning("Database failure: %s", type(exc).__name__)
        return error("The database is unavailable. Please try again.", 503, "database_unavailable")

    @app.errorhandler(Exception)
    def unexpected_error(exc):
        if isinstance(exc, HTTPException):
            return error(exc.description, exc.code, "http_error")
        app.logger.exception("Unhandled request error")
        return error("Something went wrong. Please try again.", 500, "server_error")

    @app.get("/api/health")
    def health():
        return jsonify(status="ok")

    @app.get("/api/ready")
    def ready():
        db.command("ping")
        return jsonify(status="ready")

    @app.get("/api/bootstrap")
    def bootstrap():
        # Only the Google web client ID and display metadata are public.
        return jsonify(ready=True, google_client_id=app.config["GOOGLE_CLIENT_ID"],
                       personas=public_personas())

    register_auth(app, db)
    register_chats(app, db, store)
    return app
