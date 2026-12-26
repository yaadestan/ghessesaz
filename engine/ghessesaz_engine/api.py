"""HTTP API. Sounds and voices travel as raw little-endian float32: 24 kHz mono samples, and [frames, 32] latents."""

from __future__ import annotations

from dataclasses import asdict
from pathlib import Path
from typing import Annotated

import numpy as np
from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .incoming import other_origin, read_body
from .keep import default_folder, keep_router
from .likeness import VoicePrinter
from .mcp_api import add_mcp
from .models import ModelStore
from .sounds import LONGEST, Kind, SoundMaker
from .speech import LATENT_SIZE, Speaker
from .voices import voices_router

RATE = 24_000
# Raised when the page needs something new of the engine; 2: phoneme tokens in Persian text, 3: sounds and music,
# 4: copies of stories and the library on disk, 5: whose voice a sound is,
# 6: the folder of voices.
API = 6
MAX_CLIP = 30 * RATE
MAX_RAW = 20_000_000  # bytes; more than three minutes of sound


async def _raw_body(request: Request) -> bytes:
    return await read_body(request, MAX_RAW)


Raw = Annotated[bytes, Depends(_raw_body)]


def _floats(body: bytes) -> np.ndarray:
    if not body or len(body) % 4:
        raise HTTPException(422, "expected raw float32 numbers")
    values = np.frombuffer(body, "<f4")
    if not np.isfinite(values).all():
        raise HTTPException(422, "expected finite numbers")
    return values


def _raw(values: np.ndarray) -> Response:
    return Response(values.astype("<f4").tobytes(), media_type="application/octet-stream")


def create_app(
    models: ModelStore,
    speaker: Speaker,
    page: Path | None = None,
    sound_models: dict[Kind, ModelStore] | None = None,
    maker: SoundMaker | None = None,
    stories: Path | None = None,
    printer: VoicePrinter | None = None,
) -> FastAPI:
    app = FastAPI(title="Ghessesaz engine")
    # Other sites must not reach the engine through a name that points to this computer.
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "testserver"])

    @app.middleware("http")
    async def own_page_only(request: Request, call_next):
        if other_origin(request):
            return Response(status_code=403)
        response = await call_next(request)
        # A new version of the program must not wait for the browser to forget the old page. Built files have new names.
        if not request.url.path.startswith("/assets/"):
            response.headers.setdefault("cache-control", "no-cache")
        return response

    def require(store: ModelStore) -> None:
        if store.status.state != "ready":
            raise HTTPException(409, "the model is not downloaded yet")

    @app.get("/api/status")
    def status() -> dict:
        return {"api": API, **asdict(models.status)}

    @app.post("/api/model", status_code=202)
    def download() -> dict:
        models.download()
        return asdict(models.status)

    @app.post("/api/voice")
    def voice(clip: Raw) -> Response:
        require(models)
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
        require(models)
        latents = _floats(voice)
        if len(latents) % LATENT_SIZE:
            raise HTTPException(422, "expected the voice as /api/voice returns it")
        return _raw(speaker.speak(text, latents.reshape(-1, LATENT_SIZE), seed, temperature, pause))

    @app.post("/api/likeness")
    def likeness(sound: Raw) -> Response:
        """The voice as 256 numbers of length 1; the product of two says how alike they are."""
        if printer is None:
            raise HTTPException(404, "this engine cannot tell voices apart")
        require(models)
        return _raw(printer.print(_floats(sound)[:MAX_CLIP], RATE))

    def sounds_of(kind: Kind) -> ModelStore:
        if maker is None or sound_models is None:
            raise HTTPException(404, "this engine makes no sounds")
        return sound_models[kind]

    @app.get("/api/sounds/{kind}")
    def sound_status(kind: Kind) -> dict:
        return asdict(sounds_of(kind).status)

    @app.post("/api/sounds/{kind}/model", status_code=202)
    def download_sounds(kind: Kind) -> dict:
        store = sounds_of(kind)
        store.download()
        return asdict(store.status)

    @app.post("/api/sounds/{kind}")
    def sound(
        kind: Kind,
        prompt: Annotated[str, Query(min_length=1, max_length=1000)],
        seconds: Annotated[float, Query(ge=0.5, le=LONGEST)],
        seed: Annotated[int, Query(ge=0, lt=2**31)] = 1,
    ) -> Response:
        require(sounds_of(kind))
        return _raw(maker.make(kind, prompt, seconds, seed))

    kept = stories or default_folder()
    app.include_router(keep_router(kept))
    app.include_router(voices_router(kept / "صداها"))

    add_mcp(app, page)
    models.root.mkdir(parents=True, exist_ok=True)
    app.mount("/models", StaticFiles(directory=models.root))
    if page and page.exists():
        app.mount("/", StaticFiles(directory=page, html=True))
    return app
