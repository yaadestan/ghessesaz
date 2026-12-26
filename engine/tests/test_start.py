import http.server
import json
import socket
import sys
import threading
import webbrowser
from pathlib import Path

import pytest

from ghessesaz_engine.__main__ import is_program, is_running, main, page_folder
from ghessesaz_engine.models import ROOT, models_folder


def test_the_project_keeps_its_page_and_models(monkeypatch):
    monkeypatch.delenv("GHESSESAZ_MODELS", raising=False)
    assert page_folder() == ROOT / "web" / "dist"
    assert models_folder() == ROOT / "models"


def test_the_packaged_program_keeps_models_with_the_user(monkeypatch, tmp_path):
    monkeypatch.delenv("GHESSESAZ_MODELS", raising=False)
    monkeypatch.setattr(sys, "frozen", True, raising=False)
    monkeypatch.setattr(sys, "_MEIPASS", str(tmp_path), raising=False)
    assert page_folder() == tmp_path / "page"
    assert models_folder() == Path.home() / ".ghessesaz" / "models"


def test_nothing_runs_on_a_closed_port():
    assert not is_running("http://127.0.0.1:9")


def test_from_the_code_it_stays_a_terminal_program(monkeypatch):
    monkeypatch.delattr(sys, "frozen", raising=False)
    assert not is_program()


def test_a_taken_port_opens_no_page_of_another_program(monkeypatch):
    monkeypatch.setattr(webbrowser, "open", lambda address: pytest.fail("opened the other program"))
    with socket.create_server(("127.0.0.1", 0)) as other:
        port = other.getsockname()[1]
        monkeypatch.setattr(sys, "argv", ["ghessesaz", "--port", str(port)])
        with pytest.raises(SystemExit, match=f"uses port {port}"):
            main()


def test_the_engine_is_asked_without_the_proxy_of_the_system(monkeypatch):
    class Engine(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(200)
            self.end_headers()
            self.wfile.write(json.dumps({"state": "ready"}).encode())

        def log_message(self, *_):
            pass

    with http.server.HTTPServer(("127.0.0.1", 0), Engine) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        monkeypatch.setenv("http_proxy", "http://127.0.0.1:9")
        monkeypatch.delenv("no_proxy", raising=False)
        assert is_running(f"http://127.0.0.1:{server.server_port}")
        server.shutdown()
