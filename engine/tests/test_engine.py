import hashlib
import http.server
import shutil
import threading
import time
from contextlib import contextmanager

import numpy as np
import pytest
from fastapi.testclient import TestClient

from ghessesaz_engine import api, models
from ghessesaz_engine.api import create_app
from ghessesaz_engine.likeness import features
from ghessesaz_engine.models import ModelStore, fetch


class FakeSpeaker:
    def encode_voice(self, clip):
        return np.ones((len(clip) // 1920, 32), "f4")

    def speak(self, text, voice, seed, temperature, pause):
        self.said = (text, voice.shape, seed)
        return np.full(2400, 0.5, "f4")


@pytest.fixture
def speaker():
    return FakeSpeaker()


@pytest.fixture
def client(tmp_path, speaker):
    (tmp_path / "model").write_bytes(b"weights")
    return TestClient(create_app(ModelStore(tmp_path, {"model": "unused"}), speaker))


def test_a_clip_becomes_a_voice_that_speaks(client, speaker):
    voice = client.post("/api/voice", content=np.zeros(19200, "f4").tobytes())
    assert voice.status_code == 200
    sound = client.post("/api/speech", params={"text": "سلام", "seed": 7}, content=voice.content)
    assert np.frombuffer(sound.content, "<f4").tolist() == [0.5] * 2400
    assert speaker.said == ("سلام", (10, 32), 7)


@pytest.mark.parametrize("body", [b"", b"123", np.array([np.nan], "f4").tobytes()])
def test_a_broken_clip_is_refused(client, body):
    assert client.post("/api/voice", content=body).status_code == 422


def test_nothing_is_spoken_before_the_model_is_here(tmp_path, speaker):
    client = TestClient(create_app(ModelStore(tmp_path, {"model": "unused"}), speaker))
    assert client.get("/api/status").json()["state"] == "missing"
    assert client.post("/api/voice", content=np.zeros(8, "f4").tobytes()).status_code == 409


def test_other_sites_cannot_use_the_engine(client):
    assert client.get("/api/status", headers={"origin": "https://example.com"}).status_code == 403
    # Another program of this computer that shows pages, on a port of its own.
    assert client.get("/api/status", headers={"origin": "http://localhost:5173"}).status_code == 403
    assert client.get("/api/status", headers={"origin": "http://testserver"}).status_code == 200


def test_a_body_without_end_is_refused(client, monkeypatch):
    monkeypatch.setattr(api, "MAX_RAW", 1000)
    for path in ("/api/voice", "/api/likeness", "/api/speech?text=a"):
        assert client.post(path, content=bytes(1004)).status_code == 413
    assert client.get("/api/status", headers={"host": "example.com"}).status_code == 400


def test_an_interrupted_download_goes_on(tmp_path):
    data = bytes(range(256)) * 4000
    ranges = []

    class Flaky(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            asked = self.headers.get("Range")
            start = int(asked[6:-1]) if asked else 0
            ranges.append(start)
            self.send_response(206 if asked else 200)
            self.send_header("Content-Length", str(len(data) - start))
            self.end_headers()
            self.wfile.write(data[start:] if asked else data[: len(data) // 2])

        def log_message(self, *_):
            pass

    server = http.server.HTTPServer(("127.0.0.1", 0), Flaky)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        fetch(f"http://127.0.0.1:{server.server_port}/f", tmp_path / "f", lambda _: None)
    finally:
        server.shutdown()
    assert (tmp_path / "f").read_bytes() == data
    assert ranges == [0, len(data) // 2]


def test_a_new_version_of_the_page_is_seen_at_once(tmp_path, speaker):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("page")
    (tmp_path / "assets" / "a.js").write_text("code")
    client = TestClient(create_app(ModelStore(tmp_path / "models", {}), speaker, tmp_path))
    assert client.get("/").headers["cache-control"] == "no-cache"
    assert "cache-control" not in client.get("/assets/a.js").headers


def test_a_voice_becomes_a_direction(tmp_path):
    class Printer:
        def print(self, sound, rate):
            assert rate == 24_000
            return np.full(256, 1 / 16, np.float32) * np.sign(sound[0])

    client = TestClient(create_app(ModelStore(tmp_path, {}), None, printer=Printer()))
    answer = client.post("/api/likeness", content=np.ones(100, np.float32).tobytes())
    assert np.frombuffer(answer.content, np.float32).tolist() == [1 / 16] * 256


def test_the_loudness_of_the_bands_has_no_colour_of_its_own():
    noise = np.random.default_rng(1).normal(0, 0.1, 24_000).astype(np.float32)
    bands = features(noise, 24_000)
    assert bands.shape == (98, 80)
    assert abs(bands.mean(0)).max() < 1e-4
    assert features(np.zeros(10, np.float32), 24_000).shape[1] == 80


@contextmanager
def served(body):
    """A server that gives `body` to every request; yields its address."""

    class Plain(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(200)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *_):
            pass

    server = http.server.HTTPServer(("127.0.0.1", 0), Plain)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        yield f"http://127.0.0.1:{server.server_port}/f"
    finally:
        server.shutdown()


@pytest.mark.parametrize("body", [b"<html>log in</html>", b"wrong!!"])
def test_a_wrong_file_is_refused(tmp_path, monkeypatch, body):
    monkeypatch.setattr(models.time, "sleep", lambda _: None)
    expected = (7, hashlib.sha256(b"weights").hexdigest())
    with served(body) as url, pytest.raises(models.Broken):
        fetch(url, tmp_path / "f", lambda _: None, expected)
    assert not (tmp_path / "f").exists() and not (tmp_path / "f.part").exists()


def test_a_full_disk_is_told_before_anything_is_fetched(tmp_path, monkeypatch):
    monkeypatch.setattr(models.shutil, "disk_usage", lambda _: shutil._ntuple_diskusage(1, 1, 0))
    store = ModelStore(tmp_path, {"model": "http://127.0.0.1:9/f"}, {"model": (7, "")})
    store.download()
    for _ in range(100):
        if store.status.state != "downloading":
            break
        time.sleep(0.02)
    assert store.status.state == "failed" and "دیسک" in store.status.error
