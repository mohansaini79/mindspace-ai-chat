import os
from datetime import timedelta
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")


class Config:
    MONGODB_URI = os.getenv("MONGODB_URI", "").strip()
    MONGODB_DB = os.getenv("MONGODB_DB", "megaminds_chat")
    GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "").strip()
    JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "").strip()
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(hours=int(os.getenv("JWT_EXPIRES_HOURS", "8")))
    GROQ_API_KEY = os.getenv("GROQ_API_KEY", "").strip()
    GROQ_MODEL = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile").strip()
    FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")
    MAX_CONTENT_LENGTH = 96 * 1024
    CONTEXT_MESSAGES = 30


def missing_settings(config):
    fields = ("MONGODB_URI", "GOOGLE_CLIENT_ID", "JWT_SECRET_KEY", "GROQ_API_KEY", "GROQ_MODEL")
    missing = [key for key in fields if not config.get(key) or
               config[key].lower().startswith(("your-", "replace-with-", "mongodb+srv://user:password",
                                               "mongodb+srv://username:password"))]
    if len(config.get("JWT_SECRET_KEY", "")) < 32 and "JWT_SECRET_KEY" not in missing:
        missing.append("JWT_SECRET_KEY")
    return missing
