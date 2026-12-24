import sys
from pathlib import Path

from ghessesaz_engine.__main__ import is_running, page_folder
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
