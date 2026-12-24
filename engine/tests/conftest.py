import pytest


@pytest.fixture(autouse=True)
def no_writing_in_the_users_folders(monkeypatch, tmp_path):
    monkeypatch.setenv("GHESSESAZ_STORIES", str(tmp_path / "stories-of-tests"))


@pytest.fixture(autouse=True)
def own_home(tmp_path, monkeypatch):
    """The engine keeps the MCP token in the user's folder; a test keeps it in its own."""
    monkeypatch.setenv("GHESSESAZ_HOME", str(tmp_path / "home"))
