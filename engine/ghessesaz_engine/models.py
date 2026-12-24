"""The model files on disk and their download, with the progress for the page."""

from __future__ import annotations

import errno
import hashlib
import http.client
import os
import shutil
import sys
import threading
import time
import traceback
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

# Fixed revisions, so that a download can be checked against what was tried.
_POKKA = "https://huggingface.co/bgub/pokka/resolve/b446ce463298e0b45565b8885c6ab5d74b5e141e/pokka-q8"
_TINYASR = "https://huggingface.co/TelegramMessenger/TinyASR/resolve/7a22af6ecb5b28aab96afb92be6b528b079a4d7d/models"
_TINYASR_CODE = "https://raw.githubusercontent.com/dkaraush/tinyasr/39021c5372df3d311c9968583c60331e03ab097b/web"
_WESPEAKER = (
    "https://huggingface.co/Wespeaker/wespeaker-voxceleb-resnet34-LM"
    "/resolve/f0c48c298fd835726c27956a5d617bad7115627e/voxceleb_resnet34_LM.onnx"
)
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
ATTEMPTS = 8  # in a row without a byte; the waits between them add up to a minute and a half
ROOM = 200_000_000  # left free beside the models

# Size and SHA-256 of each file of the revisions above.
SUMS: dict[str, tuple[int, str]] = {
    name: (int(size), digest)
    for name, size, digest in (
        line.split()
        for line in """
pokka/config.json 1683 fdae4ba6ff648fcf19ab3fa12643a368f14ce7aa0cdfb2a7eecb14850301c23f
pokka/tokenizer-v5.json 961201 631b948cc618319785a833f1d210b2d4c4278e7a2690cc0d559578e771036b46
pokka/frontend-pin.json 22034 a3079a793bba5eaf3c02d3e2b0283503d0d7a0dc83861bd37286e7e7d1cd40b1
pokka/voices/voices.json 25971 615dabde306764eafbd84afba8a6a74f51e4f7ad661e0b83fb7453d7155beb7d
pokka/model.safetensors 486576568 ab8ede4792d1efb9ac0d91825737ed9ae44c7ffdb93ef98463a57afc1f11b514
tinyasr/tinyasr.wasm 885977 feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7
tinyasr/silero_vad.onnx.gz 1936861 4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13
tinyasr/fa.tzf.gz 35815690 88dce8f9af55e337f325834222808017fe5764a35e5a8ac52375b4779808e71f
wespeaker/voice.onnx 26530309 7bb2f06e9df17cdf1ef14ee8a15ab08ed28e8d0ef5054ee135741560df2ec068
stable-audio/LICENSE.md 11852 d6f6b1a4dce5c852bd6d7d9482d002baf0ccdb71e662250b73be9eec8764ee8d
stable-audio/LICENSE_GEMMA.md 10541 e77acc0d3163bb7534675045c584b4d04b387b529239fc4b3647da0a01ba4745
stable-audio/tokenizer.model 4241003 61a7b147390c64585d6c3543dd6fc636906c9af3865a5548f27f31aee1d4c8e2
stable-audio/decoder.tflite 94092016 2fc31cdc42a54342233fb8c6da636565b1191d97002665e21812e981490434a6
stable-audio/reader.tflite 563818608 8530d0b3e6b9b9dcf1239145c2a853fb749708eaddbb472ff8f0802b50059372
stable-audio/effect.tflite 539350360 d3f99409f446eff9a625768ba2ee09a2347ea90c4897c1662fbcd8837fae3045
stable-audio/music.tflite 539350360 1d8ef99bf10f51cc52b68f7b527d3773828e700758b253edd8a8e088a906e241
""".strip().splitlines()
    )
}

State = Literal["missing", "downloading", "ready", "failed"]


@dataclass
class Status:
    state: State
    progress: float = 0
    error: str | None = None


class Broken(OSError):
    """What arrived is not the file that was asked for."""


def matches(file: Path, expected: tuple[int, str]) -> bool:
    size, digest = expected
    if file.stat().st_size != size:
        return False
    with file.open("rb") as content:
        return hashlib.file_digest(content, "sha256").hexdigest() == digest


def fetch(url: str, target: Path, on_bytes: Callable[[int], None], expected: tuple[int, str] | None = None) -> None:
    """Downloads a file, going on where an interrupted download stopped, and checks it when told what it should be."""
    target.parent.mkdir(parents=True, exist_ok=True)
    part = target.with_name(target.name + ".part")
    failures = 0
    while True:
        have = part.stat().st_size if part.exists() else 0
        try:
            if not (expected and have >= expected[0]):  # nothing is left to ask for
                _receive(url, part, have, on_bytes, expected)
            if expected and not matches(part, expected):
                part.unlink()
                raise Broken(f"{url}: not the expected content")
            shutil.move(part, target)
            return
        except (OSError, http.client.HTTPException) as error:
            status = getattr(error, "code", None)
            if getattr(error, "errno", None) == errno.ENOSPC or (status and status < 500 and status != 429):
                raise
            # Only tries in a row count: a line that drops now and then still gets the whole file.
            failures = 1 if part.exists() and part.stat().st_size > have else failures + 1
            if failures == (2 if isinstance(error, Broken) else ATTEMPTS):  # wrong content rarely gets right
                raise
            time.sleep(min(2 ** (failures - 1), 30))


def _receive(url: str, part: Path, have: int, on_bytes: Callable[[int], None], expected: tuple[int, str] | None) -> None:
    resume = {"Range": f"bytes={have}-"} if have else {}
    request = urllib.request.Request(url, headers={"User-Agent": "ghessesaz", **resume})
    try:
        response = urllib.request.urlopen(request, timeout=30)
    except urllib.error.HTTPError as error:
        if error.code == 416 and have:  # nothing is left to download
            return
        raise
    with response:
        start = have if response.status == 206 else 0
        left = int(response.headers.get("Content-Length") or 0)
        # A login page of a hotel or a filter must not take the place of what is here already.
        if expected and left and start + left != expected[0]:
            raise Broken(f"{url}: {start + left} bytes offered, {expected[0]} expected")
        size = start
        with part.open("ab" if start else "wb") as file:
            while block := response.read(1 << 18):
                file.write(block)
                size += len(block)
                on_bytes(size)
    if left and size < start + left:
        raise ConnectionError(f"{url}: cut off at {size} bytes")


def _persian(number: float) -> str:
    return f"{number:.1f}".translate(str.maketrans("0123456789.", "۰۱۲۳۴۵۶۷۸۹٫"))


def told(error: Exception, missing: int) -> str:
    """What went wrong, for the user. The log has the technical words."""
    if getattr(error, "errno", None) == errno.ENOSPC:
        need = _persian(max(missing, ROOM) / 1e9)
        return f"جای خالی روی دیسک کم است. حدود {need} گیگابایت آزاد کن و دوباره امتحان کن."
    if isinstance(error, Broken):
        return "آنچه رسید فایل درست نبود (شاید فیلتر یا صفحهٔ ورود شبکه). اینترنت را بررسی کن و دوباره امتحان کن."
    if isinstance(error, PermissionError):
        return "ویندوز اجازهٔ نوشتن فایل‌ها را نداد. برنامه را ببند، دوباره باز کن و امتحان کن."
    return "دانلود قطع شد. اینترنت را بررسی کن و دوباره امتحان کن؛ آنچه گرفته شده نگه داشته می‌شود."


class ModelStore:
    """The files of one model. Two models may share some: what one has downloaded is there for the other."""

    _downloading = threading.Lock()  # one model after the other, so that a shared file is not written twice at once

    def __init__(self, root: Path = MODELS, files: dict[str, str] = FILES, sums: dict[str, tuple[int, str]] = SUMS):
        self.root = root
        self.files = files
        self._sums = sums
        self._status = Status("ready" if not self._missing() else "missing")
        self._lock = threading.Lock()

    def _missing(self) -> list[str]:
        return [name for name in self.files if not (self.root / name).exists()]

    def _bytes(self, names: list[str]) -> int:
        return sum(self._sums.get(name, (0, ""))[0] for name in names)

    def _missing_bytes(self) -> int:
        """What is still to come, without what an earlier try left here."""
        parts = [self.root / f"{name}.part" for name in self._missing()]
        return self._bytes(self._missing()) - sum(part.stat().st_size for part in parts if part.exists())

    @property
    def status(self) -> Status:
        return self._status

    def download(self) -> None:
        """Starts the download in the background; does nothing while it runs or when everything is here."""
        with self._lock:
            if self._status.state in ("downloading", "ready"):
                return
            self._status = Status("downloading", self._status.progress)
        threading.Thread(target=self._run, daemon=True).start()

    def _run(self) -> None:
        try:
            with self._downloading:
                total = self._bytes(list(self.files)) or 1
                done = total - self._bytes(self._missing())
                self.root.mkdir(parents=True, exist_ok=True)
                if (need := self._missing_bytes()) and shutil.disk_usage(self.root).free < need + ROOM:
                    raise OSError(errno.ENOSPC, "not enough room for the models")
                for name in self._missing():
                    report = lambda size, base=done: self._report((base + size) / total)  # noqa: E731
                    fetch(self.files[name], self.root / name, report, self._sums.get(name))
                    done += self._bytes([name])
            self._status = Status("ready", 1)
        except Exception as error:  # whatever it is, the state must not stay "downloading"
            traceback.print_exc()
            self._status = Status("failed", self._status.progress, told(error, self._missing_bytes()))

    def _report(self, share: float) -> None:
        self._status.progress = min(0.99, share)
