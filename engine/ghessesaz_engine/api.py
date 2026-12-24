"""HTTP API. Sounds and voices travel as raw little-endian float32: 24 kHz mono samples, and [frames, 32] latents."""

from __future__ import annotations

from dataclasses import asdict
from pathlib import Path
from typing import Annotated

import numpy as np
from fastapi import Body, FastAPI, HTTPException, Query, Request, Response
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .models import ModelStore
from .speech import LATENT_SIZE, Speaker

RATE = 24_000
MAX_CLIP = 30 * RATE
Raw = Annotated[bytes, Body(media_type="application/octet-stream")]


def _floats(body: bytes) -> np.ndarray:
    if not body or len(body) % 4:
        raise HTTPException(422, "expected raw float32 numbers")
    values = np.frombuffer(body, "<f4")
    if not np.isfinite(values).all():
        raise HTTPException(422, "expected finite numbers")
    return values


def _raw(values: np.ndarray) -> Response:
    return Response(values.astype("<f4").tobytes(), media_type="application/octet-stream")


def create_app(models: ModelStore, speaker: Speaker, page: Path | None = None) -> FastAPI:
    app = FastAPI(title="Ghessesaz engine")
    # Other sites must not reach the engine through a name that points to this computer.
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "testserver"])

    @app.middleware("http")
    async def same_origin(request: Request, call_next):
        origin = request.headers.get("origin")
        if origin and origin.split("://")[-1].split(":")[0] not in ("127.0.0.1", "localhost"):
            return Response(status_code=403)
        return await call_next(request)

    def require_model() -> None:
        if models.status.state != "ready":
            raise HTTPException(409, "the model is not downloaded yet")

    @app.get("/api/status")
    def status() -> dict:
        return asdict(models.status)

    @app.post("/api/model", status_code=202)
    def download() -> dict:
        models.download()
        return asdict(models.status)

    @app.post("/api/voice")
    def voice(clip: Raw) -> Response:
        require_model()
        samples = _floats(clip)
        if len(samples) > MAX_CLIP:
            raise HTTPException(422, "the clip is longer than 30 seconds")
        return _raw(speaker.encode_voice(samples))

    @app.post("/api/speech")
    def speech(
        voice: Raw,
        text: Annotated[str, Query(min_length=1, max_length=2000)],
        seed: Annotated[int, Query(ge=0, lt=2**31)] = 1,
        temperature: Annotated[float, Query(ge=0, le=1.5)] = 0.25,
        pause: Annotated[float, Query(ge=0, le=2)] = 0.11,
    ) -> Response:
        require_model()
        latents = _floats(voice)
        if len(latents) % LATENT_SIZE:
            raise HTTPException(422, "expected the voice as /api/voice returns it")
        return _raw(speaker.speak(text, latents.reshape(-1, LATENT_SIZE), seed, temperature, pause))

    models.root.mkdir(parents=True, exist_ok=True)
    app.mount("/models", StaticFiles(directory=models.root))
    if page and page.exists():
        app.mount("/", StaticFiles(directory=page, html=True))
    return app
