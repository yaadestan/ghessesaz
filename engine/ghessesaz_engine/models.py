"""The model files on disk and their download, with the progress for the page."""

from __future__ import annotations

import os
import shutil
import sys
import threading
import urllib.error
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from .sounds import Kind

ROOT = Path(__file__).resolve().parents[2]


def models_folder() -> Path:
    """In the project, or for the packaged program in the user's own folder, so that a new version finds the models again."""
    if chosen := os.environ.get("GHESSESAZ_MODELS"):
        return Path(chosen)
    return Path.home() / ".ghessesaz" / "models" if getattr(sys, "frozen", False) else ROOT / "models"


MODELS = models_folder()

_POKKA = "https://huggingface.co/bgub/pokka/resolve/main/pokka-q8"
_TINYASR = "https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models"
_TINYASR_CODE = "https://raw.githubusercontent.com/dkaraush/tinyasr/39021c5372df3d311c9968583c60331e03ab097b/web"
_WESPEAKER = "https://huggingface.co/Wespeaker/wespeaker-voxceleb-resnet34-LM/resolve/main/voxceleb_resnet34_LM.onnx"
# The page reads the TinyASR files from here too, and works without the internet afterwards.
FILES = {
    "pokka/config.json": f"{_POKKA}/config.json",
    "pokka/tokenizer-v5.json": f"{_POKKA}/tokenizer-v5.json",
    "pokka/frontend-pin.json": f"{_POKKA}/frontend-pin.json",
    "pokka/voices/voices.json": f"{_POKKA}/voices/voices.json",
    "tinyasr/tinyasr.wasm": f"{_TINYASR_CODE}/tinyasr.wasm",
    "tinyasr/silero_vad.onnx.gz": f"{_TINYASR}/silero_vad.onnx.gz",
    "tinyasr/fa.tzf.gz": f"{_TINYASR}/fa.tzf.gz",
    "pokka/model.safetensors": f"{_POKKA}/model.safetensors",
    "wespeaker/voice.onnx": _WESPEAKER,
}
TOTAL_BYTES = 552_000_000  # about; for the progress bar

_STABLE_AUDIO = "https://huggingface.co/stabilityai/stable-audio-3-optimized/resolve/30cb2644da54bfa63275d1bc7f1fa67fc718680f"
_STABLE_AUDIO_CODE = "https://raw.githubusercontent.com/Stability-AI/stable-audio-3/4007b6f2987bcb760626c2b4ae3e3541753984e9"
_BOTH_SOUNDS = {
    "stable-audio/LICENSE.md": f"{_STABLE_AUDIO}/LICENSE.md",
    "stable-audio/LICENSE_GEMMA.md": f"{_STABLE_AUDIO}/LICENSE_GEMMA.md",
    "stable-audio/tokenizer.model": f"{_STABLE_AUDIO_CODE}/optimized/tflite/models/tokenizer.model",
    "stable-audio/decoder.tflite": f"{_STABLE_AUDIO}/tflite/same-s/dec_w8a8.tflite",
    "stable-audio/reader.tflite": f"{_STABLE_AUDIO}/tflite/t5gemma/encoder_fp16.tflite",
}
SOUND_FILES: dict[Kind, dict[str, str]] = {
    "effect": {**_BOTH_SOUNDS, "stable-audio/effect.tflite": f"{_STABLE_AUDIO}/tflite/sa3-sm-sfx/dit_w8a8.tflite"},
    "music": {**_BOTH_SOUNDS, "stable-audio/music.tflite": f"{_STABLE_AUDIO}/tflite/sa3-sm-music/dit_w8a8.tflite"},
}
SOUND_BYTES = 1_202_000_000
ATTEMPTS = 20

State = Literal["missing", "downloading", "ready", "failed"]


@dataclass
class Status:
    state: State
    progress: float = 0
    error: str | None = None


def fetch(url: str, target: Path, on_bytes: Callable[[int], None]) -> None:
    """Downloads a file, going on where an interrupted download stopped."""
    target.parent.mkdir(parents=True, exist_ok=True)
    part = target.with_name(target.name + ".part")
    for attempt in range(ATTEMPTS):
        have = part.stat().st_size if part.exists() else 0
        resume = {"Range": f"bytes={have}-"} if have else {}
        request = urllib.request.Request(url, headers={"User-Agent": "ghessesaz", **resume})
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                resumed = response.status == 206
                left = int(response.headers.get("Content-Length") or 0)
                size = have if resumed else 0
                expected = size + left
                with part.open("ab" if resumed else "wb") as file:
                    while block := response.read(1 << 18):
                        file.write(block)
                        size += len(block)
                        on_bytes(size)
                if left and size < expected:
                    continue
            shutil.move(part, target)
            return
        except urllib.error.HTTPError as error:
            if error.code != 416 or not have:  # 416: nothing is left to download
                raise
            shutil.move(part, target)
            return
        except OSError:
            if attempt == ATTEMPTS - 1:
                raise


class ModelStore:
    """The files of one model. Two models may share some: what one has downloaded is there for the other."""

    _downloading = threading.Lock()  # one model after the other, so that a shared file is not written twice at once

    def __init__(self, root: Path = MODELS, files: dict[str, str] = FILES, size: int = TOTAL_BYTES):
        self.root = root
        self.files = files
        self._size = size
        self._status = Status("ready" if not self._missing() else "missing")
        self._lock = threading.Lock()

    def _missing(self) -> list[str]:
        return [name for name in self.files if not (self.root / name).exists()]

    @property
    def status(self) -> Status:
        return self._status

    def download(self) -> None:
        """Starts the download in the background; does nothing while it runs or when everything is here."""
        with self._lock:
            if self._status.state in ("downloading", "ready"):
                return
            self._status = Status("downloading")
        threading.Thread(target=self._run, daemon=True).start()

    def _run(self) -> None:
        try:
            with self._downloading:
                done = sum((self.root / name).stat().st_size for name in self.files if (self.root / name).exists())
                for name in self._missing():
                    fetch(self.files[name], self.root / name, lambda size, base=done: self._report(base + size))
                    done += (self.root / name).stat().st_size
            self._status = Status("ready", 1)
        except OSError as error:
            self._status = Status("failed", self._status.progress, str(error))

    def _report(self, size: int) -> None:
        self._status.progress = min(0.99, size / self._size)
