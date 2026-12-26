"""The user's own voices: a folder for each voice, and in it a sound file for each mood. Nothing in it is changed."""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

from fastapi import APIRouter, HTTPException, Response
from fastapi.responses import FileResponse

SOUNDS = {".mp3", ".wav", ".ogg", ".oga", ".opus", ".m4a", ".aac", ".flac", ".webm"}
MOST = 2000  # files; more is not a folder of voices
README_NAME = "راهنما.txt"
README = """برای هر صدا یک پوشه بساز و برای هر لحن یک فایل ۳ تا ۵ ثانیه‌ای داخلش بگذار:

    سارا/معمولی.mp3
    سارا/خوشحال.mp3
    سارا/غمگین.mp3

لحن‌ها: معمولی، خوشحال، هیجان‌زده، غمگین، ترسیده، عصبانی، آرام
فقط «معمولی» لازم است. فایل دوم یک لحن را «خوشحال ۲.mp3» بنام.
بعد کتابخانهٔ برنامه را باز کن؛ صداها خودشان می‌آیند و در کارت هر نقش، «از شخصیت‌های من»، هستند.
"""


def _show(folder: Path) -> None:
    if sys.platform == "win32":
        os.startfile(folder)
    else:
        subprocess.Popen(["open" if sys.platform == "darwin" else "xdg-open", str(folder)])


def voices_router(folder: Path) -> APIRouter:
    router = APIRouter(prefix="/api/voices")

    @router.get("")
    def everything() -> dict:
        files = []
        for path in sorted(folder.rglob("*")) if folder.is_dir() else ():
            if path.suffix.lower() not in SOUNDS or not path.is_file():
                continue
            about = path.stat()
            files.append({"path": path.relative_to(folder).as_posix(), "size": about.st_size, "changedAt": about.st_mtime})
            if len(files) == MOST:
                break
        return {"folder": str(folder), "files": files}

    @router.get("/file")
    def sound(path: str) -> Response:
        root = folder.resolve()
        found = (root / path).resolve()
        if not found.is_relative_to(root) or found.suffix.lower() not in SOUNDS or not found.is_file():
            raise HTTPException(404, "no such voice")
        return FileResponse(found)

    @router.post("/open", status_code=204)
    def show() -> None:
        """Makes the folder when it is not there, and shows it in the window of the system."""
        folder.mkdir(parents=True, exist_ok=True)
        if not (folder / README_NAME).exists():
            (folder / README_NAME).write_text(README, "utf-8-sig")
        _show(folder)

    return router
