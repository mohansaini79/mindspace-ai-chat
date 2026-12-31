"""Only used by the local launcher. Never registers a substitute login or AI."""
from flask import Flask, jsonify
from flask_cors import CORS
from pymongo.errors import PyMongoError

from . import create_app
from .config import Config, missing_settings
from .personas import public_personas


def local_app():
    missing = missing_settings(vars(Config))
    if not missing:
        try:
            return create_app()
        except (PyMongoError, ValueError) as exc:
            print("Could not initialize MongoDB. Check backend/.env and Atlas network access.",
                  type(exc).__name__)
            missing = ["MONGODB_URI"]
    print("Local setup in progress. Configure backend/.env:", ", ".join(missing))
    app = Flask(__name__)
    CORS(app, origins=["http://localhost:5173"])

    @app.get("/api/bootstrap")
    def bootstrap():
        return jsonify(ready=False, missing=missing, personas=public_personas())

    @app.get("/api/health")
    def health():
        return jsonify(status="ok", ready=False)

    @app.get("/api/ready")
    def ready():
        return jsonify(status="setup_required"), 503

    @app.route("/api/<path:route>", methods=["GET", "POST", "PATCH", "DELETE"])
    def unavailable(route):
        return jsonify(error={"code": "setup_required",
                              "message": "Complete local setup before signing in."}), 503

    return app
