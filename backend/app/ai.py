"""Bound recent context and call Groq once, outside the database transaction."""
from flask import current_app
from groq import Groq
from pymongo import DESCENDING

from .personas import PERSONAS
from .viva import instruction, is_viva


def completion(messages, persona, doc, regenerate=False):
    prompt = instruction(doc, regenerate) if is_viva(doc) else PERSONAS[persona]["prompt"]
    try:
        groq_client = current_app.config.get("GROQ_CLIENT") or Groq(api_key=current_app.config["GROQ_API_KEY"], timeout=90, max_retries=0)
        result = groq_client.chat.completions.create(
            model=current_app.config["GROQ_MODEL"],
            max_completion_tokens=4096,
            messages=[{"role": "system", "content": prompt}] + messages,
        )
        text = result.choices[0].message.content
        if not isinstance(text, str) or not text.strip():
            raise ValueError("Empty AI response")
        return text.strip()
    except Exception as exc:
        current_app.logger.warning("Groq request failed: %s", type(exc).__name__)
        return None


def recent_context(db, cid, exclude_id=None):
    query = {"conversation_id": cid}
    if exclude_id:
        query["_id"] = {"$ne": exclude_id}
    docs = list(db.messages.find(query).sort([("created_at", DESCENDING), ("_id", DESCENDING)])
                .limit(current_app.config["CONTEXT_MESSAGES"]))
    # Keep the newest complete exchanges within a bounded input budget.
    context = []
    remaining = 84000
    for item in docs:
        remaining -= len(item["content"].encode("utf-8"))
        if remaining < 0:
            break
        context.append({"role": item["role"], "content": item["content"]})
    if context and context[-1]["role"] == "assistant":
        context.pop()
    return context[::-1]
