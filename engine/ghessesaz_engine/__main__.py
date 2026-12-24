"""Starts the engine with the page: python -m ghessesaz_engine"""

from __future__ import annotations

import argparse
import json
import sys
import threading
import urllib.request
import webbrowser
from pathlib import Path

import uvicorn

from .api import create_app
from .models import ROOT, SOUND_BYTES, SOUND_FILES, ModelStore
from .sounds import StableAudio
from .speech import PokkaSpeaker


def page_folder() -> Path:
    """The built page: inside the packaged program, or where Vite puts it in the project."""
    packed = getattr(sys, "_MEIPASS", None)
    return Path(packed) / "page" if packed else ROOT / "web" / "dist"


def is_running(address: str) -> bool:
    """Whether a Ghessesaz engine already answers there, for a second click on the program."""
    try:
        with urllib.request.urlopen(f"{address}/api/status", timeout=1) as response:
            return "state" in json.load(response)
    except (OSError, ValueError):
        return False


def main() -> None:
    options = argparse.ArgumentParser(prog="ghessesaz")
    options.add_argument("--port", type=int, default=7870)
    options.add_argument("--no-browser", action="store_true")
    chosen = options.parse_args()
    address = f"http://127.0.0.1:{chosen.port}"
    if is_running(address):
        print(f"Ghessesaz is already running: {address}")
        if not chosen.no_browser:
            webbrowser.open(address)
        return
    models = ModelStore()
    sound_models = {kind: ModelStore(files=files, size=SOUND_BYTES) for kind, files in SOUND_FILES.items()}
    maker = StableAudio(models.root / "stable-audio")
    app = create_app(models, PokkaSpeaker(models.root / "pokka"), page_folder(), sound_models, maker)
    print(f"Ghessesaz: {address}\nKeep this window open; close it to stop the program.", flush=True)
    if not chosen.no_browser:
        threading.Timer(1.5, webbrowser.open, [address]).start()
    uvicorn.run(app, host="127.0.0.1", port=chosen.port, log_level="warning")


if __name__ == "__main__":
    main()
