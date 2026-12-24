"""Starts the engine with the page: python -m ghessesaz_engine"""

from __future__ import annotations

import argparse
import threading
import webbrowser

import uvicorn

from .api import create_app
from .models import ROOT, ModelStore
from .speech import PokkaSpeaker


def main() -> None:
    options = argparse.ArgumentParser(prog="ghessesaz")
    options.add_argument("--port", type=int, default=7870)
    options.add_argument("--no-browser", action="store_true")
    chosen = options.parse_args()
    models = ModelStore()
    app = create_app(models, PokkaSpeaker(models.root / "pokka"), ROOT / "web" / "dist")
    if not chosen.no_browser:
        threading.Timer(1.5, webbrowser.open, [f"http://127.0.0.1:{chosen.port}"]).start()
    uvicorn.run(app, host="127.0.0.1", port=chosen.port, log_level="warning")


if __name__ == "__main__":
    main()
