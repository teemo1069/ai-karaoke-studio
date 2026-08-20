import base64
import hashlib
import hmac
import json
import time

from app.auth import verify_session_token


def _token(payload: dict[str, object], secret: str) -> str:
    encoded = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip("=")
    signature = hmac.new(secret.encode(), encoded.encode(), hashlib.sha256).digest()
    return f"{encoded}.{base64.urlsafe_b64encode(signature).decode().rstrip('=')}"


def test_accepts_valid_short_lived_token() -> None:
    secret = "s" * 32
    session_id = "6fb16461-2cfa-4b42-a803-faf778e75a79"
    origin = "https://example.test"
    token = _token({"sid": session_id, "origin": origin, "exp": int(time.time()) + 120}, secret)
    assert verify_session_token(token, session_id, origin, secret)


def test_rejects_tampered_or_expired_token() -> None:
    secret = "s" * 32
    session_id = "6fb16461-2cfa-4b42-a803-faf778e75a79"
    origin = "https://example.test"
    expired = _token({"sid": session_id, "origin": origin, "exp": int(time.time()) - 1}, secret)
    assert not verify_session_token(expired, session_id, origin, secret)
    assert not verify_session_token(expired + "x", session_id, origin, secret)
