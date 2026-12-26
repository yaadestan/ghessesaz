"""Starts the engine with the page: python -m ghessesaz_engine

The packaged program on Windows has no console and lives beside the clock (desktop.py); everywhere else it runs in a terminal.
"""

from __future__ import annotations

import argparse
import contextlib
import json
import sys
import threading
import webbrowser
from pathlib import Path

import uvicorn
from fastapi import FastAPI

from . import desktop
from .api import create_app
from .computer import ask
from .likeness import WeSpeaker
from .models import ROOT, SOUND_FILES, ModelStore
from .sounds import StableAudio
from .speech import PokkaSpeaker

PORT_TAKEN = (
    "Another program uses port {port}. Close it and start again.\n"
    "The port does not change by itself: the browser keeps the stories under this address."
)


def page_folder() -> Path:
    """The built page: inside the packaged program, or where Vite puts it in the project."""
    packed = getattr(sys, "_MEIPASS", None)
    return Path(packed) / "page" if packed else ROOT / "web" / "dist"


def is_running(address: str) -> bool:
    """Whether a Ghessesaz engine already answers there, for a second click on the program."""
    try:
        with ask(f"{address}/api/status", timeout=1) as response:
            return "state" in json.load(response)
    except (OSError, ValueError):
        return False


def build_app() -> FastAPI:
    models = ModelStore()
    sound_models = {kind: ModelStore(files=files) for kind, files in SOUND_FILES.items()}
    maker = StableAudio(models.root / "stable-audio")
    printer = WeSpeaker(models.root / "wespeaker" / "voice.onnx")
    return create_app(models, PokkaSpeaker(models.root / "pokka"), page_folder(), sound_models, maker, printer=printer)


def is_program() -> bool:
    return sys.platform == "win32" and bool(getattr(sys, "frozen", False))


def main() -> None:
    options = argparse.ArgumentParser(prog="ghessesaz")
    options.add_argument("--port", type=int, default=7870)
    options.add_argument("--no-browser", action="store_true")
    options.add_argument("--quit", action="store_true", help="close the running Windows program")
    chosen = options.parse_args()
    if chosen.quit:
        if sys.platform == "win32":
            from .tray import quit_running

            quit_running()
        return
    if is_program():
        desktop.run(chosen.port, not chosen.no_browser, build_app, is_running)
        return
    address = f"http://127.0.0.1:{chosen.port}"
    if is_running(address):
        print(f"Ghessesaz is already running: {address}")
        if not chosen.no_browser:
            webbrowser.open(address)
        return
    bound = desktop.listen(chosen.port)
    if not bound:
        raise SystemExit(PORT_TAKEN.format(port=chosen.port))
    app = build_app()
    print(f"Ghessesaz: {address}\nKeep this window open; close it to stop the program.", flush=True)
    if not chosen.no_browser:
        threading.Timer(1.5, webbrowser.open, [address]).start()
    with contextlib.suppress(KeyboardInterrupt):  # Ctrl+C is the ordinary way to stop
        uvicorn.Server(uvicorn.Config(app, log_level="warning")).run(sockets=[bound])


if __name__ == "__main__":
    main()
