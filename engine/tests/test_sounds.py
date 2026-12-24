import numpy as np
import pytest
from fastapi.testclient import TestClient

from ghessesaz_engine.api import create_app
from ghessesaz_engine.models import SOUND_FILES, ModelStore
from ghessesaz_engine.sounds import pieces, resampled, schedule


class FakeMaker:
    def make(self, kind, prompt, seconds, seed):
        self.asked = (kind, prompt, seconds, seed)
        return np.zeros(round(seconds * 24_000), "f4")


@pytest.fixture
def maker():
    return FakeMaker()


@pytest.fixture
def client(tmp_path, maker):
    (tmp_path / "effect").write_bytes(b"weights")
    stores = {kind: ModelStore(tmp_path, {kind: "unused"}) for kind in ("effect", "music")}
    return TestClient(create_app(ModelStore(tmp_path, {}), None, None, stores, maker))


def test_a_description_becomes_a_sound(client, maker):
    sound = client.post("/api/sounds/effect", params={"prompt": "door creaks", "seconds": 1.5, "seed": 4})
    assert len(sound.content) == 1.5 * 24_000 * 4
    assert maker.asked == ("effect", "door creaks", 1.5, 4)


def test_a_model_that_is_not_here_is_not_used(client):
    assert client.get("/api/sounds/effect").json()["state"] == "ready"
    assert client.get("/api/sounds/music").json()["state"] == "missing"
    assert client.post("/api/sounds/music", params={"prompt": "x", "seconds": 5}).status_code == 409


@pytest.mark.parametrize("wrong", [{"prompt": "", "seconds": 5}, {"prompt": "x", "seconds": 500}])
def test_wrong_wishes_are_refused(client, wrong):
    assert client.post("/api/sounds/effect", params=wrong).status_code == 422


def test_there_are_two_kinds_and_they_share_most_files(client):
    assert client.get("/api/sounds/voice").status_code == 422
    assert len(SOUND_FILES["effect"].keys() & SOUND_FILES["music"].keys()) == 5


def test_noise_goes_from_all_to_none():
    noise = schedule()
    assert (noise[0], noise[-1], len(noise)) == (1, 0, 9)
    assert (np.diff(noise) < 0).all()


@pytest.mark.parametrize("length", [5, 64, 65, 200, 257])
def test_pieces_cover_every_place(length):
    covered = np.concatenate([np.arange(start + first, start + last) for start, first, last in pieces(length, 64)])
    assert sorted(set(covered)) == list(range(length))


def test_a_tone_keeps_its_pitch_at_the_other_rate():
    lower = resampled(np.sin(2 * np.pi * 440 * np.arange(44_100) / 44_100))
    assert len(lower) == 24_000
    assert np.abs(np.fft.rfft(lower)).argmax() == 440
    assert np.abs(lower).max() == pytest.approx(1, abs=0.01)
