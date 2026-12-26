import errno
import hashlib
import os

import pytest
from fastapi.testclient import TestClient

from ghessesaz_engine import keep
from ghessesaz_engine.api import create_app
from ghessesaz_engine.models import ModelStore

SOUND = b"\x01\x00\x02\x00"
HASH = hashlib.sha256(SOUND).hexdigest()
STORY = "0f8e1a52-1111-2222-3333-444455556666"


@pytest.fixture
def folder(tmp_path):
    return tmp_path / "kept"


@pytest.fixture
def client(tmp_path, folder):
    return TestClient(create_app(ModelStore(tmp_path / "models", {}), None, stories=folder))


def put(client, text, *, base=None, at=1, id=STORY, sounds=()):
    body = {"title": "قصه", "changedAt": at, "content": {"text": text}, "sounds": list(sounds), "base": base}
    return client.put("/api/keep/stories/document", params={"id": id}, json=body)


def read(client, id=STORY):
    return client.get("/api/keep/stories/document", params={"id": id}).json()


def test_nothing_is_made_before_something_is_kept(client, folder):
    assert client.get("/api/keep").json() == {"folder": str(folder), "documents": []}
    assert not folder.exists()


def test_a_story_and_its_sounds_come_back(client, folder):
    assert client.post("/api/keep/missing", json=[HASH]).json() == [HASH]
    assert put(client, "a", sounds=[HASH]).status_code == 409
    assert client.put(f"/api/keep/sounds/{HASH}", content=SOUND).status_code == 204
    assert client.post("/api/keep/missing", json=[HASH]).json() == []
    saved = put(client, "a", sounds=[HASH]).json()
    assert read(client)["content"] == {"text": "a"}
    assert client.get(f"/api/keep/sounds/{HASH}").content == SOUND
    assert [d["revision"] for d in client.get("/api/keep").json()["documents"]] == [saved["revision"]]
    assert (folder / "README.txt").exists()


def test_a_wrong_sound_is_refused(client):
    assert client.put(f"/api/keep/sounds/{HASH}", content=b"other").status_code == 422


def test_what_was_not_seen_or_is_older_is_never_overwritten(client):
    first = put(client, "a", at=5).json()["revision"]
    assert put(client, "a", at=9).status_code == 200  # the same again is no conflict
    second = put(client, "b", base=first, at=6).json()["revision"]
    stale = put(client, "c", base=first, at=7)
    assert (stale.status_code, stale.json()["revision"]) == (409, second)
    assert put(client, "c", at=7).status_code == 409
    assert put(client, "c", base=second, at=5).status_code == 409
    assert read(client)["content"] == {"text": "b"}


def test_a_few_earlier_versions_are_kept(client, folder, monkeypatch):
    base = put(client, "0").json()["revision"]
    for i in range(1, 4):
        base = put(client, str(i), base=base).json()["revision"]
    versions = folder / "stories" / STORY / "versions"
    assert len(list(versions.iterdir())) == 1  # close together, only the first of them
    monkeypatch.setattr(keep, "VERSION_GAP", 0)
    for i in range(4, 14):
        base = put(client, str(i), base=base).json()["revision"]
    assert len(list(versions.iterdir())) == keep.VERSIONS


def test_removing_hides_and_only_then_can_it_be_deleted(client, folder, monkeypatch):
    client.put(f"/api/keep/sounds/{HASH}", content=SOUND)
    revision = put(client, "a", sounds=[HASH]).json()["revision"]
    ask = {"id": STORY}
    assert client.delete("/api/keep/stories/document", params=ask).status_code == 409
    other = {**ask, "removed": True, "base": "not what is there"}
    assert client.patch("/api/keep/stories/document", params=other).json()["removed"] is False
    assert client.patch("/api/keep/stories/document", params={**ask, "removed": True, "base": revision}).json()["removed"]
    assert read(client)["content"] == {"text": "a"}
    os.utime(folder / "sounds" / HASH[:2] / f"{HASH}.pcm", (0, 0))
    assert client.delete("/api/keep/stories/document", params=ask).status_code == 204
    assert client.get("/api/keep").json()["documents"] == []
    assert client.get(f"/api/keep/sounds/{HASH}").status_code == 404


@pytest.mark.parametrize("id", ["../../x", "..\\..\\x", "C:\\x", "con", "..", "کتاب/صدا"])
def test_no_id_leaves_the_folder(client, folder, tmp_path, id):
    assert put(client, "a", id=id).status_code == 200
    assert read(client, id)["id"] == id
    written = [path for path in tmp_path.rglob("current.json")]
    assert [path.parent.parent for path in written] == [folder / "stories"]
    assert len(written[0].parent.name) == 64


def test_a_hash_is_only_a_hash(client):
    assert client.get("/api/keep/sounds/..%5C..%5Cx").status_code in (404, 422)
    assert client.put("/api/keep/sounds/abc", content=b"").status_code == 422
    assert client.post("/api/keep/missing", json=["../x"]).status_code == 422


def test_too_much_is_refused(client, monkeypatch):
    monkeypatch.setattr(keep, "MAX_DOCUMENT", 10)
    assert put(client, "a").status_code == 413


def test_a_full_disk_leaves_what_was_there(client, folder, monkeypatch):
    first = put(client, "a").json()["revision"]

    def full(_):
        raise OSError(errno.ENOSPC, "No space left on device")

    monkeypatch.setattr(os, "fsync", full)
    assert put(client, "b", base=first).status_code == 507
    monkeypatch.undo()
    assert read(client)["content"] == {"text": "a"}
    assert not list(folder.rglob("*.part"))


def test_a_damaged_file_is_set_aside_not_lost(client, folder):
    put(client, "a")
    current = folder / "stories" / STORY / "current.json"
    current.write_text("{broken")
    assert put(client, "b").status_code == 200
    assert [path.read_text() for path in current.parent.glob("damaged-*.json")] == ["{broken"]


def test_the_last_version_stands_in_for_a_damaged_file(client, folder, monkeypatch):
    monkeypatch.setattr(keep, "VERSION_GAP", 0)
    put(client, "b", base=put(client, "a").json()["revision"])
    current = folder / "stories" / STORY / "current.json"
    current.write_bytes(bytes(50))
    [listed] = client.get("/api/keep").json()["documents"]
    kept = client.get("/api/keep/stories/document", params={"id": listed["id"]}).json()
    assert kept["revision"] == listed["revision"]
    client.patch("/api/keep/stories/document", params={"id": listed["id"], "removed": True})
    assert client.get("/api/keep").json()["documents"][0]["removed"]
    assert [path.read_bytes() for path in current.parent.glob("damaged-*.json")] == [bytes(50)]


def test_other_sites_cannot_reach_what_is_kept(client):
    assert client.get("/api/keep", headers={"origin": "https://example.com"}).status_code == 403


def test_the_folder_can_be_chosen(monkeypatch, tmp_path):
    monkeypatch.setenv("GHESSESAZ_STORIES", str(tmp_path))
    assert keep.default_folder() == tmp_path
    monkeypatch.delenv("GHESSESAZ_STORIES")
    assert keep.default_folder().name == "قصه‌ساز"


def test_a_file_of_someone_else_does_not_stop_saving(client, folder, monkeypatch):
    base = put(client, "0").json()["revision"]
    versions = folder / "stories" / STORY / "versions"
    versions.mkdir()
    (versions / "notes.json").write_text("{}")
    monkeypatch.setattr(keep, "VERSION_GAP", 0)
    assert put(client, "1", base=base).status_code == 200


def test_one_locked_document_hides_no_other(client, monkeypatch):
    put(client, "a")
    put(client, "b", id="another-story")
    read_bytes = keep.Path.read_bytes

    def held(path):
        if path.parent.name == STORY:
            raise PermissionError
        return read_bytes(path)

    monkeypatch.setattr(keep.Path, "read_bytes", held)
    assert [document["id"] for document in client.get("/api/keep").json()["documents"]] == ["another-story"]


def test_cleaning_looks_at_documents_only(client, folder):
    client.put(f"/api/keep/sounds/{HASH}", content=SOUND)
    put(client, "a")
    (folder / "صداها" / "زن" / "سارا").mkdir(parents=True)
    (folder / "صداها" / "زن" / "سارا" / "about.json").write_text("{}")
    sound = folder / "sounds" / HASH[:2] / f"{HASH}.pcm"
    os.utime(sound, (0, 0))
    client.patch("/api/keep/stories/document", params={"id": STORY, "removed": True})
    client.delete("/api/keep/stories/document", params={"id": STORY})
    assert not sound.exists()
