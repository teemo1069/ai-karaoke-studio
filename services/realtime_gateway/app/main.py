from __future__ import annotations

import asyncio
import json
import logging
import time
import uuid

import numpy as np
from fastapi import FastAPI, WebSocket, WebSocketDisconnect

from .protocol import StartMessage
from .auth import verify_session_token
from .separator import DemucsRealtimeSeparator
from .settings import Settings
from .windowing import SlidingWindow

settings = Settings()
app = FastAPI(title="AI Karaoke Realtime Gateway", version="0.1.0")
separator: DemucsRealtimeSeparator | None = None
inference_slots = asyncio.Semaphore(settings.max_concurrent_inference)
logger = logging.getLogger("ai_karaoke.realtime")


@app.on_event("startup")
def load_model() -> None:
    global separator
    separator = DemucsRealtimeSeparator(settings.model_name, settings.device)


@app.get("/healthz")
def health() -> dict[str, object]:
    return {"status": "ok" if separator else "loading", "model": settings.model_name, "device": settings.device}


@app.websocket("/v1/realtime/{session_id}")
async def realtime_session(websocket: WebSocket, session_id: str) -> None:
    origin = websocket.headers.get("origin", "")
    allowed = {item.strip() for item in settings.allowed_origins.split(",") if item.strip()}
    try:
        uuid.UUID(session_id)
    except ValueError:
        await websocket.close(code=4400, reason="invalid session")
        return
    if origin not in allowed:
        await websocket.close(code=4403, reason="origin not allowed")
        return
    await websocket.accept()
    try:
        start = StartMessage.model_validate_json(await websocket.receive_text())
        if start.type != "start" or start.format != "f32le":
            await websocket.close(code=4400, reason="unsupported protocol")
            return
        if not verify_session_token(start.token, session_id, origin, settings.signing_secret):
            await websocket.close(code=4401, reason="invalid or expired token")
            return
        if separator is None:
            await websocket.send_text(json.dumps({"type": "error", "detail": "AI model is not ready"}))
            await websocket.close(code=1013)
            return
        window = SlidingWindow(start.sampleRate, start.channels, settings.window_seconds, settings.hop_seconds, settings.context_seconds)
        await websocket.send_text(json.dumps({"type": "ready", "detail": "GPU 模型已載入，正在累積前置音訊", "sessionId": session_id}))
        processed = 0
        connected_at = time.monotonic()
        while True:
            if time.monotonic() - connected_at > settings.max_session_seconds:
                await websocket.close(code=1000, reason="session limit reached")
                return
            message = await websocket.receive()
            if message.get("type") == "websocket.disconnect":
                break
            payload = message.get("bytes")
            if payload is None:
                continue
            if len(payload) > settings.max_frame_bytes:
                await websocket.close(code=4400, reason="audio frame too large")
                return
            samples = np.frombuffer(payload, dtype="<f4")
            if samples.size % start.channels:
                await websocket.close(code=4400, reason="misaligned pcm frame")
                return
            for audio_window in window.push(samples):
                began = time.perf_counter()
                async with inference_slots:
                    separated = await asyncio.to_thread(separator.separate, audio_window, start.sampleRate)
                elapsed_ms = round((time.perf_counter() - began) * 1000)
                output = window.commit(separated)
                await websocket.send_text(json.dumps({"type": "processing", "detail": "AI 伴奏串流中", "latencyMs": elapsed_ms}))
                await websocket.send_bytes(output.astype("<f4", copy=False).tobytes())
                processed += len(output)
    except WebSocketDisconnect:
        return
    except Exception:
        logger.exception("Realtime session failed")
        try:
            await websocket.send_text(json.dumps({"type": "error", "detail": "AI 串流處理失敗"}))
            await websocket.close(code=1011)
        except RuntimeError:
            pass
