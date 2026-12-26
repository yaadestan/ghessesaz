import sys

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
    assert client.get("/api/voices").json() == {"folder": str(folder), "files": [], "cards": [], "complete": False}
    assert not folder.exists()
    (folder / "سارا").mkdir(parents=True)
    (folder / "سارا" / "معمولی.MP3").write_bytes(b"sound")
    (folder / "سارا" / "notes.txt").write_text("no")
    (folder / "سارا" / "کارت.txt").write_text("جنسیت: زن", "utf-8-sig")
    listed = client.get("/api/voices").json()
    assert listed["complete"]
    assert listed["cards"] == [{"path": "سارا/کارت.txt", "text": "جنسیت: زن"}]
    [found] = listed["files"]
    assert (found["path"], found["size"]) == ("سارا/معمولی.MP3", 5)
    assert client.get("/api/voices/file", params={"path": found["path"]}).content == b"sound"


@pytest.mark.parametrize(
    "path",
    ["../secret.mp3", "سارا/../../secret.mp3", "سارا", "none.mp3", "notes.txt"] + ["//host/share/a.mp3", "C:/a.mp3", "/a.mp3"],
)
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


def test_no_other_computer_is_asked(client, folder, monkeypatch):
    (folder / "سارا").mkdir(parents=True)
    monkeypatch.setattr(voices.Path, "resolve", lambda path: pytest.fail("looked at the path"))
    assert client.get("/api/voices/file", params={"path": r"\\host\share\a.mp3"}).status_code == 404


def test_says_when_the_list_is_not_everything(client, folder, monkeypatch):
    folder.mkdir(parents=True)
    for name in "abc":
        (folder / f"{name}.mp3").write_bytes(b"sound")
    assert client.get("/api/voices").json()["complete"]
    monkeypatch.setattr(voices, "MOST", 2)
    listed = client.get("/api/voices").json()
    assert (len(listed["files"]), listed["complete"]) == (2, False)


def test_a_file_that_cannot_be_read_hides_no_other(client, folder, monkeypatch):
    folder.mkdir(parents=True)
    (folder / "card.txt").write_text("x")
    (folder / "a.mp3").write_bytes(b"sound")
    opened = voices.Path.open

    def held(path, *rest, **named):
        if path.name == "card.txt":
            raise PermissionError
        return opened(path, *rest, **named)

    monkeypatch.setattr(voices.Path, "open", held)
    listed = client.get("/api/voices").json()
    assert ([file["path"] for file in listed["files"]], listed["complete"]) == (["a.mp3"], False)


@pytest.mark.skipif(sys.platform != "win32", reason="only Windows has junctions")
def test_does_not_list_what_a_junction_leads_to(client, folder, tmp_path):
    import _winapi

    (tmp_path / "elsewhere").mkdir()
    (tmp_path / "elsewhere" / "s.mp3").write_bytes(b"secret")
    folder.mkdir(parents=True)
    _winapi.CreateJunction(str(tmp_path / "elsewhere"), str(folder / "link"))
    listed = client.get("/api/voices").json()
    assert (listed["files"], listed["complete"]) == ([], False)


def test_knows_a_card_that_an_arabic_keyboard_named(client, folder):
    folder.mkdir(parents=True)
    (folder / "كارت.txt").write_text("سن: پیر", "utf-8")
    assert [card["text"] for card in client.get("/api/voices").json()["cards"]] == ["سن: پیر"]
