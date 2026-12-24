import pytest


@pytest.fixture(autouse=True)
def no_writing_in_the_users_folders(monkeypatch, tmp_path):
    monkeypatch.setenv("GHESSESAZ_STORIES", str(tmp_path / "stories-of-tests"))
