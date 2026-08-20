from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time


def verify_session_token(token: str, session_id: str, origin: str, secret: str) -> bool:
    if len(secret) < 32:
        return False
    try:
        payload_part, signature_part = token.split(".", 1)
        expected = hmac.new(secret.encode("utf-8"), payload_part.encode("ascii"), hashlib.sha256).digest()
        supplied = _decode_base64url(signature_part)
        if not hmac.compare_digest(expected, supplied):
            return False
        payload = json.loads(_decode_base64url(payload_part).decode("utf-8"))
        now = int(time.time())
        expires_at = int(payload["exp"])
        return (
            payload.get("sid") == session_id
            and payload.get("origin") == origin
            and now <= expires_at <= now + 300
        )
    except (ValueError, TypeError, KeyError, UnicodeDecodeError, json.JSONDecodeError):
        return False


def _decode_base64url(value: str) -> bytes:
    padding = "=" * (-len(value) % 4)
    return base64.urlsafe_b64decode(value + padding)
