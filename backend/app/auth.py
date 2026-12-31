"""Verify a Google credential and issue an application JWT."""
from flask import jsonify
from flask_jwt_extended import create_access_token, jwt_required
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token
from pymongo import ReturnDocument

from .common import body, error, owner, user_json, utcnow


def register_auth(app, db):
    @app.post("/api/auth/google")
    @app.post("/api/auth/google/callback")
    def google_login():
        data = body()
        credential = data.get("credential") if data else None
        if not isinstance(credential, str) or not credential or len(credential) > 20000:
            return error("A Google credential is required.")
        try:
            verifier = app.config.get("GOOGLE_TOKEN_VERIFIER") or id_token.verify_oauth2_token
            info = verifier(credential, google_requests.Request(), app.config["GOOGLE_CLIENT_ID"])
            if info.get("iss") not in ("accounts.google.com", "https://accounts.google.com"):
                raise ValueError("Invalid issuer")
            if not info.get("sub") or not info.get("email") or info.get("email_verified") is not True:
                raise ValueError("Unverified identity")
        except Exception:
            return error("Google sign-in failed. Please try again.", 401, "invalid_google_credential")
        now = utcnow()
        user = db.users.find_one_and_update(
            {"google_sub": info["sub"]},
            {"$set": {"email": info["email"], "name": info.get("name") or info["email"],
                      "picture": info.get("picture", ""), "updated_at": now},
             "$setOnInsert": {"created_at": now}},
            upsert=True, return_document=ReturnDocument.AFTER)
        return jsonify(token=create_access_token(identity=str(user["_id"])), user=user_json(user))

    @app.get("/api/auth/me")
    @jwt_required()
    def me():
        user = db.users.find_one({"_id": owner()})
        if not user:
            return error("Your account no longer exists. Please sign in again.", 401, "unauthorized")
        return jsonify(user=user_json(user))
