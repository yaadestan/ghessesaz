"""The installed program: what it says, when it starts and how it closes. Windows calls are replaced or real where harmless."""

import socket
import sys
import threading

import pytest

from ghessesaz_engine import desktop

windows = pytest.mark.skipif(sys.platform != "win32", reason="the program with an icon is for Windows")
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"


@pytest.fixture
def said(monkeypatch, tmp_path):
    """The messages shown, with every answer "no"; nothing on the real computer is touched."""
    messages = []
    monkeypatch.setenv("GHESSESAZ_DATA", str(tmp_path))
    monkeypatch.setattr(desktop, "tell", lambda text, retry=False: messages.append(text) or False)
    monkeypatch.setattr(desktop, "claim", lambda port: True)
    monkeypatch.setattr(desktop, "open_page", lambda address: messages.append(address))
    monkeypatch.setattr(desktop, "start_log", lambda: None)
    return messages


@pytest.fixture
def taken():
    with socket.socket() as other:
        other.bind(("127.0.0.1", 0))
        other.listen()
        yield other.getsockname()[1]


def test_the_default_browser_opens_a_window_of_its_own():
    assert desktop.app_window_command("http://127.0.0.1:7870", CHROME) == [CHROME, "--app=http://127.0.0.1:7870"]


FIREFOX = r"C:\Program Files\Mozilla Firefox\firefox.exe"
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"


def test_a_browser_without_app_windows_gets_an_edge_window():
    assert desktop.app_window_command("http://127.0.0.1:7870", FIREFOX, EDGE) == [EDGE, "--app=http://127.0.0.1:7870"]
    assert desktop.app_window_command("http://127.0.0.1:7870", CHROME, EDGE)[0] == CHROME
    assert desktop.app_window_command("http://127.0.0.1:7870", FIREFOX) is None


@pytest.mark.parametrize("browser, told", [(FIREFOX, 1), (CHROME, 0)])
def test_where_the_old_stories_are_is_told_once_when_another_browser_opens(monkeypatch, tmp_path, browser, told):
    messages, started = [], []
    monkeypatch.setenv("GHESSESAZ_DATA", str(tmp_path))
    monkeypatch.setattr(desktop, "focus_window", lambda: False)
    monkeypatch.setattr(desktop, "default_browser", lambda: browser)
    monkeypatch.setattr(desktop, "edge", lambda: EDGE)
    monkeypatch.setattr(desktop, "start_browser", started.append)
    monkeypatch.setattr(desktop, "tell", lambda text, **kind: messages.append(text))
    desktop.open_page("http://127.0.0.1:7870")
    desktop.open_page("http://127.0.0.1:7870")
    assert len(started) == 2
    assert len(messages) == told


def test_the_port_is_taken_or_free(taken):
    assert desktop.listen(taken) is None
    bound = desktop.listen(0)
    assert bound
    bound.close()


def test_a_taken_port_is_told_in_persian_and_not_changed(said, taken):
    with pytest.raises(SystemExit):
        desktop.run(taken, True, lambda: pytest.fail("no engine on another port"), lambda address: False)
    assert said == [desktop.PORT_TAKEN.format(port=taken)]


def test_without_a_browser_no_message_waits_for_a_click(said, taken):
    with pytest.raises(SystemExit):
        desktop.run(taken, False, lambda: None, lambda address: False)
    assert said == []


def test_a_second_start_opens_the_first_one(said):
    desktop.run(7911, True, lambda: pytest.fail("a second engine"), lambda address: True)
    assert said == ["http://127.0.0.1:7911"]


def test_a_second_start_waits_for_one_that_is_still_starting(said, monkeypatch):
    monkeypatch.setattr(desktop, "claim", lambda port: False)
    answers = iter([False, False, True, True])
    desktop.run(7911, True, lambda: pytest.fail("a second engine"), lambda address: next(answers))
    assert said == ["http://127.0.0.1:7911"]


def test_a_crash_is_shown_with_the_place_of_the_log(said):
    def broken():
        raise ValueError("boom")

    with pytest.raises(SystemExit):
        desktop.run(0, True, broken, lambda address: False)
    assert said == [desktop.FAILED.format(log=desktop.log_file())]


def test_the_log_takes_what_would_go_to_the_console(monkeypatch, tmp_path):
    monkeypatch.setenv("GHESSESAZ_DATA", str(tmp_path))
    monkeypatch.setattr(sys, "stdout", None)
    monkeypatch.setattr(sys, "stderr", None)
    monkeypatch.setattr(desktop.faulthandler, "enable", lambda stream: None)
    desktop.log_file().write_text("x" * (desktop.LOG_LIMIT + 1))
    desktop.start_log()
    print("سلام")
    sys.stdout.close()
    assert "سلام" in desktop.log_file().read_text(encoding="utf-8")
    assert desktop.log_file().stat().st_size < 1000  # the old one was put aside


@windows
def test_only_the_first_instance_claims_a_port():
    assert desktop.claim(1)
    assert not desktop.claim(1)


@windows
def test_the_icon_runs_its_items_and_closes_when_asked():
    from ghessesaz_engine import tray

    chosen = []
    ready = threading.Event()
    icons = []

    def run():
        icons.append(tray.Tray("آزمایش", [("یک", lambda: chosen.append(1)), None], "خروج"))
        ready.set()
        icons[0].loop()

    thread = threading.Thread(target=run, daemon=True)
    thread.start()
    assert ready.wait(5)
    icons[0]._choose(1)
    icons[0]._choose(2)  # the line
    assert chosen == [1]
    # The last item is the way out; --quit sends the same message.
    icons[0]._choose(3)
    thread.join(5)
    assert not thread.is_alive()


def test_the_window_to_focus_is_named_as_the_page(tmp_path):
    from ghessesaz_engine.models import ROOT

    assert f"<title>{desktop.TITLE}</title>" in (ROOT / "web" / "index.html").read_text(encoding="utf-8")
