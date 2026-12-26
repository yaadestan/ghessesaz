"""The open studio pages that agents work through, the files that pass between them, and what the user chose for both."""

from __future__ import annotations

import asyncio
import json
import os
import secrets
import tempfile
import time
import webbrowser
from collections.abc import AsyncIterable, Awaitable, Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from .computer import documents
from .mcp_fetch import Unfetched, fetch

POLL = 20  # seconds a page waits for a call before it asks again
GONE = 3  # seconds without a waiting request after which a page counts as closed
ANSWER = 57  # seconds for a page to answer one call; the longest tool waits 50
UPLOAD_LIFE = 2 * 60 * 60  # a long video can take this long

AUDIO = (".wav", ".mp3", ".ogg", ".oga", ".opus", ".m4a", ".aac", ".flac", ".webm")
# What an agent may name: the endings, and the largest size.
READABLE = {"audio": (AUDIO, 30_000_000), "backup": ((".ghessesaz",), 400_000_000)}
WRITABLE = {".mp3", ".wav", ".html", ".mp4", ".zip", ".srt", ".ghessesaz", ".txt", ".m4a", ".m4b"}
RESERVED = {"con", "prn", "aux", "nul", *(f"{name}{i}" for name in ("com", "lpt") for i in range(1, 10))}
LARGEST_EXPORT = 4_000_000_000


class Refused(Exception):
    """Told to the agent or the page as it is."""


def home() -> Path:
    return Path(os.environ.get("GHESSESAZ_HOME") or Path.home() / ".ghessesaz")


def default_folder() -> Path:
    found = documents()
    return (found if found.is_dir() else Path.home()) / "Ghessesaz"


class State:
    """The token of the MCP address and the export folder, kept between starts."""

    def __init__(self, root: Path | None = None):
        self.file = (root or home()) / "agent.json"
        try:
            saved = json.loads(self.file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            saved = {}
        self.token: str = saved.get("token") or secrets.token_urlsafe(32)
        self.folder = Path(saved.get("folder") or default_folder())
        if not saved.get("token"):
            self.save()

    def save(self) -> None:
        self.file.parent.mkdir(parents=True, exist_ok=True)
        self.file.write_text(json.dumps({"token": self.token, "folder": str(self.folder)}), encoding="utf-8")
        self.file.chmod(0o600)

    def choose_folder(self, path: str) -> None:
        folder = Path(path.strip()).expanduser()
        # A network share would let an agent's file leave this computer.
        if not folder.is_absolute() or str(folder).startswith(("\\\\", "//")) or folder == Path(folder.anchor):
            raise Refused("نشانی کامل یک پوشه روی همین کامپیوتر را بنویس.")
        try:
            folder.mkdir(parents=True, exist_ok=True)
        except OSError as error:
            raise Refused(f"این پوشه ساخته نشد: {error}") from error
        self.folder = folder
        self.save()


def looks_like(kind: str, start: bytes) -> bool:
    """Whether a file starts like its kind, so that another file under its ending is not read."""
    if kind == "backup":
        return start.startswith(b"PK")
    return (
        start.startswith((b"RIFF", b"ID3", b"OggS", b"fLaC", b"\x1aE\xdf\xa3"))
        or start[4:8] == b"ftyp"
        or (len(start) > 1 and start[0] == 0xFF and start[1] & 0xE0 == 0xE0)
    )


def readable(path: str, kind: str) -> Path:
    file = Path(path)
    endings, largest = READABLE[kind]
    if not file.is_absolute() or str(file).startswith(("\\\\", "//")):
        raise Refused(f"Give the absolute path of a file on this computer, not «{path}».")
    if file.suffix.lower() not in endings:
        raise Refused(f"Only {', '.join(endings)} files are read here.")
    if not file.is_file():
        raise Refused(f"There is no file «{path}».")
    if file.stat().st_size > largest:
        raise Refused(f"The file is larger than {largest // 1_000_000} MB.")
    with file.open("rb") as opened:
        if not looks_like(kind, opened.read(12)):
            raise Refused(f"«{file.name}» is not a {kind} file inside.")
    return file


def downloaded(url: str, folder: Path) -> tuple[Path, str]:
    """A sound behind a link, as a file of its own, and the name it had there."""
    endings, largest = READABLE["audio"]
    try:
        data, name = fetch(url, largest)
    except Unfetched as problem:
        raise Refused(str(problem)) from problem
    if not looks_like("audio", data[:12]):
        raise Refused(f"What the link gives is not a sound file of a kind that is read ({', '.join(endings)}).")
    file = folder / secrets.token_hex(8)
    file.write_bytes(data)
    return file, name


def safe_name(name: str) -> str:
    """A file name without folders that every system takes."""
    name = "".join(" " if c in '\\/:*?"<>|' or ord(c) < 32 else c for c in name).strip(" .")
    stem, ending = os.path.splitext(name)
    if ending.lower() not in WRITABLE:
        raise Refused(f"A file of this kind is not written: «{ending}».")
    stem = stem[:80].strip(" .") or "story"
    if stem.split(".")[0].lower() in RESERVED:
        stem = f"_{stem}"
    return stem + ending.lower()


@dataclass
class Page:
    claimed: float = 0
    seen: float = 0
    polling: int = 0
    told: bool | None = None
    queue: list[dict] = field(default_factory=list)
    wake: asyncio.Event = field(default_factory=asyncio.Event)

    def alive(self) -> bool:
        return self.polling > 0 or time.monotonic() - self.seen < GONE


class Hub:
    def __init__(self, state: State):
        self.state = state
        self.pages: dict[str, Page] = {}
        self.waiting: dict[str, tuple[str, asyncio.Future]] = {}
        self.files: dict[str, Path] = {}
        self.uploads: dict[str, float] = {}

    def active(self) -> str | None:
        """The page that answers: of those that are open, the one that was claimed last."""
        open_pages = [(page.claimed, key) for key, page in self.pages.items() if page.alive()]
        return max(open_pages)[1] if open_pages else None

    async def poll(self, key: str, claim: bool, gone: Callable[[], Awaitable[bool]]) -> dict:
        page = self.pages.setdefault(key, Page())
        if claim or not page.claimed:
            page.claimed = time.monotonic()
            for other in self.pages.values():
                other.wake.set()
        page.polling += 1
        try:
            until = time.monotonic() + POLL
            while True:
                answering = self.active() == key
                if page.queue or answering != page.told or time.monotonic() >= until:
                    break
                page.wake.clear()
                try:
                    await asyncio.wait_for(page.wake.wait(), 1)
                except TimeoutError:
                    if await gone():
                        return {"calls": [], "active": answering}
            page.told = answering
            calls, page.queue = page.queue, []
            return {"calls": calls, "active": answering}
        finally:
            page.polling -= 1
            page.seen = time.monotonic()

    def leave(self, key: str) -> None:
        self.pages.pop(key, None)
        for _, (page, future) in list(self.waiting.items()):
            if page == key and not future.done():
                future.set_result((False, "The studio page was closed before it answered. Check studio_status."))
        for page in self.pages.values():
            page.wake.set()

    def reply(self, key: str, call: str, ok: bool, result: Any) -> None:
        page, future = self.waiting.get(call, (None, None))
        if page == key and future and not future.done():
            future.set_result((ok, result))

    async def relay(self, tool: dict, arguments: dict, client: str) -> tuple[bool, Any]:
        """Hands a call to the answering page and waits for what it says."""
        key = self.active()
        if not key:
            return False, (
                "No studio page is connected. Either قصه‌ساز is not open in a browser (studio_open opens it), or the user has not "
                "turned on the «دستیار» switch there (the robot button at the top). Ask the user; no tool can turn it on."
            )
        with tempfile.TemporaryDirectory(prefix="ghessesaz-") as folder:
            files, tickets = {}, []
            try:
                for name, kind in (tool.get("files") or {}).items():
                    given = arguments.get(name)
                    if not isinstance(given, str):
                        continue
                    if kind == "audio" and given.lower().startswith(("http:", "https:")):
                        file, called = await asyncio.to_thread(downloaded, given, Path(folder))
                    else:
                        file = readable(given, kind)
                        called = file.name
                    ticket = secrets.token_urlsafe(16)
                    self.files[ticket] = file
                    tickets.append(ticket)
                    files[name] = {"ticket": ticket, "name": called}
                return await self.send(key, tool, arguments, client, files)
            except Refused as refused:
                return False, str(refused)
            finally:
                for ticket in tickets:
                    self.files.pop(ticket, None)

    async def send(self, key: str, tool: dict, arguments: dict, client: str, files: dict) -> tuple[bool, Any]:
        """Puts a call into the queue of a page and waits for its answer."""
        if key not in self.pages:
            return False, "The studio page was closed before it got the call. Check studio_status."
        upload = None
        if tool.get("writes"):
            upload = secrets.token_urlsafe(16)
            now = time.monotonic()
            self.uploads = {ticket: until for ticket, until in self.uploads.items() if until > now}
            self.uploads[upload] = now + UPLOAD_LIFE
        identifier = secrets.token_urlsafe(8)
        future: asyncio.Future = asyncio.get_running_loop().create_future()
        self.waiting[identifier] = key, future
        page = self.pages[key]
        page.queue.append(
            {"id": identifier, "tool": tool["name"], "args": arguments, "client": client, "files": files, "upload": upload}
        )
        page.wake.set()
        try:
            until = time.monotonic() + ANSWER
            while not future.done():
                if time.monotonic() >= until or key not in self.pages or not self.pages[key].alive():
                    return False, (
                        "The studio page did not answer: it may be closed, busy or put to sleep by the browser. "
                        "Call studio_status, and check what happened before repeating a change."
                    )
                await asyncio.wait([future], timeout=0.5)
            return future.result()
        finally:
            self.waiting.pop(identifier, None)

    async def export(self, ticket: str, name: str, body: AsyncIterable[bytes]) -> Path:
        """Writes what the page made into the export folder; nothing that is there is overwritten."""
        if self.uploads.get(ticket, 0) < time.monotonic():
            raise Refused("این اجازهٔ نوشتن فایل تمام شده است.")
        name = safe_name(name)
        folder = self.state.folder
        folder.mkdir(parents=True, exist_ok=True)
        stem, ending = os.path.splitext(name)
        for number in range(1, 1000):
            target = folder / (name if number == 1 else f"{stem} ({number}){ending}")
            try:
                file = target.open("xb")
                break
            except FileExistsError:
                continue
        else:
            raise Refused("پوشهٔ خروجی پر از فایل‌های هم‌نام است.")
        size = 0
        try:
            with file:
                async for block in body:
                    size += len(block)
                    if size > LARGEST_EXPORT:
                        raise Refused("فایل خیلی بزرگ است.")
                    file.write(block)
        except BaseException:
            target.unlink(missing_ok=True)
            raise
        return target

    async def call(self, tool: dict, arguments: dict, client: str, address: str, guide: dict[str, str]) -> tuple[bool, Any]:
        """A tool call: those of the engine are answered here, the others by the page."""
        name = tool["name"]
        if not tool.get("engine"):
            return await self.relay(tool, arguments, client)
        unknown = set(arguments) - set(tool["inputSchema"].get("properties", {}))
        if unknown:
            return False, f"Wrong arguments: there is no {', '.join(sorted(unknown))}."
        if name == "guide":
            topic = arguments.get("topic") or "workflow"
            return (True, guide[topic]) if topic in guide else (False, f"No such topic. There are: {', '.join(guide)}.")
        if name == "studio_open":
            if self.active():
                return True, "A studio page is connected already."
            webbrowser.open(address)
            return True, f"Opened {address}. Ask the user to turn on the «دستیار» switch (robot button), then call studio_status."
        status: dict[str, Any] = {
            "page_connected": bool(self.active()),
            "pages_with_the_switch_on": sum(page.alive() for page in self.pages.values()),
            "export_folder": str(self.state.folder),
            "studio_address": address,
        }
        if not self.active():
            status["next"] = (await self.relay(tool, arguments, client))[1]
            return True, status
        ok, page = await self.relay(tool, arguments, client)
        return ok, {**status, **page} if ok else page
