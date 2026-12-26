import pytest
from fastapi.testclient import TestClient

from ghessesaz_engine import voices
from ghessesaz_engine.api import create_app
from ghessesaz_engine.models import ModelStore


@pytest.fixture
def client(tmp_path):
    return TestClient(create_app(ModelStore(tmp_path / "models", {}), None, stories=tmp_path / "kept"))


@pytest.fixture
def folder(tmp_path):
    return tmp_path / "kept" / "صداها"


def test_lists_sounds_only_and_makes_nothing(client, folder):
    assert client.get("/api/voices").json() == {"folder": str(folder), "files": [], "cards": []}
    assert not folder.exists()
    (folder / "سارا").mkdir(parents=True)
    (folder / "سارا" / "معمولی.MP3").write_bytes(b"sound")
    (folder / "سارا" / "notes.txt").write_text("no")
    (folder / "سارا" / "کارت.txt").write_text("جنسیت: زن", "utf-8-sig")
    listed = client.get("/api/voices").json()
    assert listed["cards"] == [{"path": "سارا/کارت.txt", "text": "جنسیت: زن"}]
    [found] = listed["files"]
    assert (found["path"], found["size"]) == ("سارا/معمولی.MP3", 5)
    assert client.get("/api/voices/file", params={"path": found["path"]}).content == b"sound"


@pytest.mark.parametrize("path", ["../secret.mp3", "سارا/../../secret.mp3", "سارا", "none.mp3", "notes.txt"])
def test_gives_nothing_from_elsewhere(client, folder, path):
    (folder / "سارا").mkdir(parents=True)
    (folder / "notes.txt").write_text("no")
    (folder.parent / "secret.mp3").write_bytes(b"secret")
    assert client.get("/api/voices/file", params={"path": path}).status_code == 404


def test_opens_the_folder_with_its_guide(client, folder, monkeypatch):
    shown = []
    monkeypatch.setattr(voices, "_show", shown.append)
    assert client.post("/api/voices/open").status_code == 204
    assert shown == [folder]
    assert "زن/سارا/معمولی.mp3" in (folder / voices.README_NAME).read_text("utf-8-sig")
