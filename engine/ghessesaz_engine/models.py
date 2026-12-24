"""The model files on disk and their download, with the progress for the page."""

from __future__ import annotations

import os
import shutil
import threading
import urllib.error
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

ROOT = Path(__file__).resolve().parents[2]
MODELS = Path(os.environ.get("GHESSESAZ_MODELS", ROOT / "models"))

_POKKA = "https://huggingface.co/bgub/pokka/resolve/main/pokka-q8"
_TINYASR = "https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models"
_TINYASR_CODE = "https://raw.githubusercontent.com/dkaraush/tinyasr/39021c5372df3d311c9968583c60331e03ab097b/web"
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
}
TOTAL_BYTES = 525_000_000  # about; for the progress bar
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
    def __init__(self, root: Path = MODELS, files: dict[str, str] = FILES):
        self.root = root
        self.files = files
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
        done = sum((self.root / name).stat().st_size for name in self.files if (self.root / name).exists())
        try:
            for name in self._missing():
                fetch(self.files[name], self.root / name, lambda size, base=done: self._report(base + size))
                done += (self.root / name).stat().st_size
            self._status = Status("ready", 1)
        except OSError as error:
            self._status = Status("failed", self._status.progress, str(error))

    def _report(self, size: int) -> None:
        self._status.progress = min(0.99, size / TOTAL_BYTES)
