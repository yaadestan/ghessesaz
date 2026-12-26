"""The user's own voices: a folder for each voice, and in it a sound file for each mood. Nothing in it is changed."""

from __future__ import annotations

import os
import subprocess
import sys
import unicodedata
from collections.abc import Callable, Iterator
from pathlib import Path, PureWindowsPath

from fastapi import APIRouter, HTTPException, Response
from fastapi.responses import FileResponse

SOUNDS = {".mp3", ".wav", ".ogg", ".oga", ".opus", ".m4a", ".aac", ".flac", ".webm"}
CARDS = {"کارت.txt", "card.txt"}
LONGEST_CARD = 4000  # bytes
MOST = 2000  # sounds; more is not a folder of voices
MOST_SEEN = 20_000  # files of any kind
README_NAME = "راهنما.txt"
README = """برای هر صدا یک پوشه بساز و برای هر لحن یک فایل ۳ تا ۵ ثانیه‌ای داخلش بگذار:

    زن/سارا/معمولی.mp3
    زن/سارا/خوشحال.mp3
    زن/سارا/کارت.txt
    مرد/عمو حسن/معمولی.mp3

لحن‌ها: معمولی، خوشحال، هیجان‌زده، غمگین، ترسیده، عصبانی، آرام
فقط «معمولی» لازم است. فایل دوم یک لحن را «خوشحال ۲.mp3» بنام.

«کارت.txt» به برنامه می‌گوید این صدا کیست و به چه نقشی می‌آید (لازم نیست، ولی کمک می‌کند):

    جنسیت: زن
    سن: جوان
    نقش‌ها: زن، دختر، شاهزاده
    توضیح: صدای روشن و شاد

اگر «زن» یا «مرد» در نقش‌ها باشد، صدا به هر زن یا مردی داده می‌شود.
بعد کتابخانهٔ برنامه را باز کن؛ صداها خودشان می‌آیند و در کارت هر نقش، «از شخصیت‌های من»، هستند.
"""


def _show(folder: Path) -> None:
    if sys.platform == "win32":
        os.startfile(folder)
    else:
        subprocess.Popen(["open" if sys.platform == "darwin" else "xdg-open", str(folder)])


def _plain(name: str) -> str:
    """An Arabic keyboard writes other letters for «ک» and «ی», and a Mac takes letters apart."""
    return unicodedata.normalize("NFC", name).replace("ك", "ک").replace("ي", "ی").lower()


def _all_files(folder: Path, failed: Callable[[OSError], None]) -> Iterator[Path]:
    """In a steady order, and only what is really inside: links out of the folder are not followed."""
    for place, folders, names in os.walk(folder, onerror=failed):
        # Windows has junctions beside links, and `os.walk` goes into those.
        inside = sorted(name for name in folders if not Path(place, name).is_junction())
        if len(inside) < len(folders):
            failed(OSError("a folder leads elsewhere"))
        folders[:] = inside
        yield from (Path(place, name) for name in sorted(names))


def list_voices(folder: Path) -> dict:
    """The sounds and the cards. `complete` says that a voice which is not among them is really gone."""
    root = folder.resolve()  # the folder itself may be a link to where the voices are
    files, cards = [], []
    complete = root.is_dir()

    def failed(_: OSError) -> None:
        nonlocal complete
        complete = False

    for seen, path in enumerate(_all_files(root, failed)):
        if len(files) == MOST or seen == MOST_SEEN:
            complete = False
            break
        name = path.relative_to(root).as_posix()
        card = _plain(path.name) in CARDS
        if not card and path.suffix.lower() not in SOUNDS or path.is_symlink():
            continue
        try:
            if card:
                with path.open("rb") as file:
                    cards.append({"path": name, "text": file.read(LONGEST_CARD).decode("utf-8-sig", "replace")})
            else:
                about = path.stat()
                files.append({"path": name, "size": about.st_size, "changedAt": about.st_mtime})
        except OSError as error:  # held by another program for now
            failed(error)
    return {"folder": str(folder), "files": files, "cards": cards, "complete": complete}


def voices_router(folder: Path) -> APIRouter:
    router = APIRouter(prefix="/api/voices")

    @router.get("")
    def everything() -> dict:
        return list_voices(folder)

    @router.get("/file")
    def sound(path: str) -> Response:
        # Before anything looks at it: a network name would make Windows sign in to that computer.
        asked = PureWindowsPath(path)
        if asked.anchor or ".." in asked.parts:
            raise HTTPException(404, "no such voice")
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
