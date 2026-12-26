"""Copies of the user's documents and sounds in a folder of their own, so that clearing a browser loses nothing.

The engine knows no stories: a document is JSON with a title and a time, and sounds are files named by their SHA-256.
    stories/<name>/current.json, versions/<ms>.json    assets/<name>/…    sounds/<2 letters>/<hash>.pcm
"""

from __future__ import annotations

import errno
import hashlib
import json
import os
import re
import shutil
import threading
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Annotated, Any, Literal, get_args

from fastapi import APIRouter, HTTPException, Query, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field, ValidationError

from .computer import documents
from .incoming import read_body

MB = 1 << 20
MAX_DOCUMENT = 50 * MB
MAX_SOUND = 200 * MB
VERSIONS = 5
VERSION_GAP = 600  # seconds; automatic saving comes every few seconds, older versions should reach further back
FRESH = 3600  # seconds in which a sound that no document names yet is left alone: its document may be on the way
HASH = re.compile(r"[0-9a-f]{64}")
# Longer than the reserved device names of Windows, and nothing that could leave the folder.
PLAIN = re.compile(r"[A-Za-z0-9_-]{8,80}")
Kind = Literal["stories", "assets"]
KINDS: tuple[Kind, ...] = get_args(Kind)
Id = Annotated[str, Query(min_length=1, max_length=200)]
README = """قصه‌ساز نسخه‌ای از قصه‌ها و کتابخانه‌ات را این‌جا نگه می‌دارد.
برای آوردنشان برنامه را باز کن: در صفحهٔ خانه، «روی این کامپیوتر».
برای پشتیبان‌گرفتن، همین پوشه را کامل کپی کن. فقط پوشهٔ «صداها» برای توست: صداهای خودت را آنجا بگذار. به بقیه دست نزن.
"""


def default_folder() -> Path:
    chosen = os.environ.get("GHESSESAZ_STORIES")
    return Path(chosen) if chosen else documents() / "قصه‌ساز"


def _write(target: Path, data: bytes) -> None:
    """All or nothing: a crash or a full disk leaves what was there."""
    target.parent.mkdir(parents=True, exist_ok=True)
    part = target.with_name(f"{target.name}.{threading.get_ident()}.part")
    try:
        with part.open("wb") as file:
            file.write(data)
            file.flush()
            os.fsync(file.fileno())
        for attempt in range(20):
            try:
                os.replace(part, target)
                return
            except PermissionError:  # Windows: a virus scanner or a backup program is reading the old file
                if attempt == 19:
                    raise
                time.sleep(0.05)
    finally:
        part.unlink(missing_ok=True)


class Document(BaseModel):
    title: str = Field(max_length=500)
    changedAt: float = Field(allow_inf_nan=False)
    content: Any
    sounds: list[str] = []
    base: str | None = None  # the revision that the sender changed
    copyOf: str | None = Field(default=None, max_length=200)


class Keep:
    def __init__(self, root: Path):
        self.root = root
        self._lock = threading.Lock()

    def _folder(self, kind: Kind, id: str) -> Path:
        return self.root / kind / (id if PLAIN.fullmatch(id) else hashlib.sha256(id.encode()).hexdigest())

    def sound_path(self, hash: str) -> Path:
        if not HASH.fullmatch(hash):
            raise HTTPException(422, "expected a SHA-256")
        return self.root / "sounds" / hash[:2] / f"{hash}.pcm"

    @staticmethod
    def _read(path: Path) -> dict | None:
        try:
            found = json.loads(path.read_bytes())
        except (FileNotFoundError, ValueError):
            return None
        return found if isinstance(found, dict) and "revision" in found else None

    @staticmethod
    def summary(document: dict) -> dict:
        return {
            key: document.get(key) for key in ("kind", "id", "title", "changedAt", "savedAt", "revision", "removed", "copyOf")
        }

    def _latest(self, folder: Path) -> dict | None:
        """The document, or its last version that can be read when it is damaged."""
        found = self._read(folder / "current.json")
        if found or not (folder / "current.json").exists():
            return found
        return next((version for path in reversed(self._versions(folder)) if (version := self._read(path))), None)

    @staticmethod
    def _versions(folder: Path) -> list[Path]:
        found = (path for path in (folder / "versions").glob("*.json") if path.stem.isdecimal())
        return sorted(found, key=lambda path: int(path.stem))

    @staticmethod
    def _keep_damaged(folder: Path) -> None:
        """For whoever can repair it."""
        os.replace(folder / "current.json", folder / f"damaged-{time.time_ns()}.json")

    def documents(self) -> list[dict]:
        found = []
        for path in self._files("*/current.json"):
            try:
                document = self._latest(path.parent)
            except OSError as error:  # held by another program for now; the others are still there
                print(f"{path}: {error}")
                continue
            if document:
                found.append(self.summary(document))
        return found

    def _files(self, pattern: str) -> Iterator[Path]:
        """Of the documents alone; the user's own voices are in this folder too."""
        for kind in KINDS:
            yield from (self.root / kind).glob(pattern)

    def get(self, kind: Kind, id: str) -> dict:
        document = self._latest(self._folder(kind, id))
        if not document:
            raise HTTPException(404, "not kept")
        return document

    def missing(self, hashes: list[str]) -> list[str]:
        missing = []
        for hash in hashes:
            try:
                os.utime(self.sound_path(hash))  # it is wanted: the cleaning leaves it alone for a while
            except FileNotFoundError:
                missing.append(hash)
        return missing

    def put_sound(self, hash: str, data: bytes) -> None:
        target = self.sound_path(hash)
        if hashlib.sha256(data).hexdigest() != hash:
            raise HTTPException(422, "the sound does not have this hash")
        _write(target, data)

    def put(self, kind: Kind, id: str, new: Document) -> tuple[bool, dict]:
        """False, with what is there, when the sender did not see the last change or has something older."""
        text = json.dumps(new.content, sort_keys=True, ensure_ascii=False, allow_nan=False)
        revision = hashlib.sha256(text.encode()).hexdigest()
        with self._lock:
            folder = self._folder(kind, id)
            current = self._read(folder / "current.json")
            if (
                current
                and current["revision"] != revision
                and (new.base != current["revision"] or new.changedAt < current["changedAt"])
            ):
                return False, self.summary(current)
            if self.missing(new.sounds):
                raise HTTPException(409, "sounds are missing")
            if not (self.root / "README.txt").exists():
                _write(self.root / "README.txt", README.encode("utf-8-sig"))
            if current and current["revision"] == revision and not current["removed"]:
                return True, self.summary(current)
            if current:
                self._set_aside(folder, current)
            elif (folder / "current.json").exists():
                self._keep_damaged(folder)
            document = {
                **new.model_dump(exclude={"base"}),
                "kind": kind,
                "id": id,
                "revision": revision,
                "savedAt": time.time() * 1000,
                "removed": False,
            }
            self._save(folder, document)
            return True, self.summary(document)

    @staticmethod
    def _save(folder: Path, document: dict) -> None:
        _write(folder / "current.json", json.dumps(document, ensure_ascii=False).encode())

    def _set_aside(self, folder: Path, current: dict) -> None:
        versions = self._versions(folder)
        now = time.time_ns() // 1_000_000
        if versions and now - int(versions[-1].stem) < VERSION_GAP * 1000:
            return
        _write(folder / "versions" / f"{now}.json", json.dumps(current, ensure_ascii=False).encode())
        old = versions[: max(0, len(versions) + 1 - VERSIONS)]
        for path in old:
            path.unlink(missing_ok=True)
        if old:
            self._clean()

    def set_removed(self, kind: Kind, id: str, removed: bool, base: str | None) -> dict:
        """Removing only hides. With `base`, nothing happens to a document that was changed since."""
        with self._lock:
            document = self.get(kind, id)
            if base in (None, document["revision"]) and document["removed"] != removed:
                document["removed"] = removed
                folder = self._folder(kind, id)
                if not self._read(folder / "current.json"):
                    self._keep_damaged(folder)
                self._save(folder, document)
            return self.summary(document)

    def delete(self, kind: Kind, id: str) -> None:
        """For good; only what was removed before."""
        with self._lock:
            if not self.get(kind, id)["removed"]:
                raise HTTPException(409, "remove it first")
            shutil.rmtree(self._folder(kind, id))
            self._clean()

    def _clean(self) -> None:
        """Deletes the sounds that no document and no version names."""
        used: set[str] = set()
        for path in self._files("*/**/*.json"):
            if path.name.startswith("damaged-"):  # its story was written again, with its sounds
                continue
            try:
                used.update(json.loads(path.read_bytes())["sounds"])
            except (OSError, ValueError, KeyError, TypeError):
                return  # a document that cannot be read may name anything
        for path in self.root.glob("sounds/*/*.pcm"):
            if path.stem not in used and time.time() - path.stat().st_mtime > FRESH:
                path.unlink(missing_ok=True)


def keep_router(folder: Path) -> APIRouter:
    keep = Keep(folder)
    router = APIRouter(prefix="/api/keep")

    def disk(work):
        try:
            return work()
        except OSError as error:
            full = error.errno in (errno.ENOSPC, errno.EDQUOT) or getattr(error, "winerror", None) == 112
            raise HTTPException(507 if full else 500, str(error)) from error

    @router.get("")
    def everything() -> dict:
        return {"folder": str(keep.root), "documents": disk(keep.documents)}

    @router.post("/missing")
    def missing(hashes: list[str]) -> list[str]:
        return disk(lambda: keep.missing(hashes))

    @router.put("/sounds/{hash}", status_code=204)
    async def put_sound(hash: str, request: Request) -> None:
        data = await read_body(request, MAX_SOUND)
        await run_in_threadpool(disk, lambda: keep.put_sound(hash, data))

    @router.get("/sounds/{hash}")
    def sound(hash: str) -> Response:
        path = keep.sound_path(hash)
        if not path.is_file():
            raise HTTPException(404, "no such sound")
        return FileResponse(path, media_type="application/octet-stream")

    @router.get("/{kind}/document")
    def document(kind: Kind, id: Id) -> dict:
        return disk(lambda: keep.get(kind, id))

    @router.put("/{kind}/document")
    async def put(kind: Kind, id: Id, request: Request) -> Response:
        try:
            new = Document.model_validate_json(await read_body(request, MAX_DOCUMENT))
            done, summary = await run_in_threadpool(disk, lambda: keep.put(kind, id, new))
        except (ValidationError, ValueError) as error:
            raise HTTPException(422, "not a document") from error
        return JSONResponse(summary, 200 if done else 409)

    @router.patch("/{kind}/document")
    def remove(kind: Kind, id: Id, removed: bool, base: str | None = None) -> dict:
        return disk(lambda: keep.set_removed(kind, id, removed, base))

    @router.delete("/{kind}/document", status_code=204)
    def delete(kind: Kind, id: Id) -> None:
        disk(lambda: keep.delete(kind, id))

    return router
