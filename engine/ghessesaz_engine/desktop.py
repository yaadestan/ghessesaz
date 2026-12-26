"""The installed program on Windows: no console, an icon beside the clock, a window of its own, Persian messages and a log.

The window is the user's default browser in its app mode (no tabs, no address bar). Stories live in the browser's
IndexedDB, so a web view with storage of its own would show an empty library to everyone who made stories before.
A default browser without that mode (Firefox) gets an Edge window, and the user is told once where the old stories are.
"""

from __future__ import annotations

import ctypes
import faulthandler
import io
import os
import socket
import subprocess
import sys
import threading
import time
import traceback
import webbrowser
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import uvicorn

NAME = "قصه‌ساز"
TITLE = NAME  # of the page, and so of its app window
CHROMIUM = {"chrome.exe", "msedge.exe", "brave.exe", "vivaldi.exe"}  # they know --app
LOG_LIMIT = 1_000_000
START_SECONDS = 60

PORT_TAKEN = (
    "برنامهٔ دیگری روی این کامپیوتر از درگاه {port} استفاده می‌کند و قصه‌ساز نمی‌تواند باز شود.\n\n"
    "آن برنامه را ببند (یا کامپیوتر را یک بار خاموش و روشن کن) و «تلاش دوباره» را بزن.\n\n"
    "قصه‌هایت به همین درگاه بسته‌اند و سر جایشان هستند."
)
NO_ANSWER = "قصه‌ساز در حال اجراست ولی پاسخ نمی‌دهد.\n\nکامپیوتر را یک بار خاموش و روشن کن و دوباره بازش کن."
NO_BROWSER = "مرورگری باز نشد.\n\nخودت مرورگر را باز کن و این نشانی را در آن بنویس:\n{address}"
FAILED = "قصه‌ساز به خطا خورد و بسته می‌شود.\n\nگزارش خطا در این فایل است:\n{log}"
OTHER_BROWSER = (
    "قصه‌ساز در پنجرهٔ خودش (با Microsoft Edge) باز می‌شود و قصه‌هایت از این به بعد همین‌جا می‌مانند.\n\n"
    "اگر پیش‌تر در مرورگر دیگرت قصه ساخته‌ای، آن‌ها همان‌جا هستند: در آن مرورگر این نشانی را باز کن، از قصه‌ات پشتیبان بگیر "
    "و این‌جا «باز کردن پشتیبان» را بزن.\n{address}"
)
FIRST_TIME = "قصه‌ساز کنار ساعت می‌ماند. برای بستن کامل، روی نشان آن راست‌کلیک کن و «خروج» را بزن."


def data_folder() -> Path:
    """For the log and small notes. Stories are in the browser and models in the user's folder, not here."""
    if chosen := os.environ.get("GHESSESAZ_DATA"):
        return Path(chosen)
    return Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "Ghessesaz"


def log_file() -> Path:
    return data_folder() / "ghessesaz.log"


def start_log() -> None:
    """A program without a console has no stdout; everything printed and every crash goes to the log instead."""
    path = log_file()
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        if path.exists() and path.stat().st_size > LOG_LIMIT:
            path.replace(path.with_suffix(".old.log"))
    except OSError:
        pass  # another instance has it open
    try:
        stream = path.open("a", encoding="utf-8", errors="replace", buffering=1)
    except OSError:
        stream = io.StringIO()
    sys.stdout = sys.stderr = stream
    if not isinstance(stream, io.StringIO):
        faulthandler.enable(stream)
    print(f"\n--- {time.strftime('%Y-%m-%d %H:%M:%S')} ---")


def tell(text: str, retry: bool = False, news: bool = False) -> bool:
    """A Windows message in Persian: an error, or news. With retry, whether the user wants to try again."""
    print(text)
    style = (0x5 | 0x30) if retry else 0x40 if news else 0x10  # retry/cancel and warning; OK with news or error
    style |= 0x80000 | 0x100000 | 0x10000  # right-aligned, right to left, in front
    buttons = {4: "تلاش دوباره", 2: "بستن"} if retry else {1: "باشه", 2: "باشه"}
    with _buttons_named(buttons):
        return ctypes.windll.user32.MessageBoxW(None, text, NAME, style) == 4  # IDRETRY


@contextmanager
def _buttons_named(labels: dict[int, str]) -> Iterator[None]:
    """Windows names the buttons of a message in its own language, often English. A hook on this thread renames them."""
    from ctypes import wintypes

    user = ctypes.WinDLL("user32")
    kind = ctypes.WINFUNCTYPE(ctypes.c_ssize_t, ctypes.c_int, wintypes.WPARAM, wintypes.LPARAM)
    user.SetWindowsHookExW.restype = wintypes.HHOOK
    user.SetWindowsHookExW.argtypes = [ctypes.c_int, kind, wintypes.HINSTANCE, wintypes.DWORD]
    user.CallNextHookEx.restype = ctypes.c_ssize_t
    user.CallNextHookEx.argtypes = [wintypes.HHOOK, ctypes.c_int, wintypes.WPARAM, wintypes.LPARAM]
    user.SetDlgItemTextW.argtypes = [wintypes.HWND, ctypes.c_int, wintypes.LPCWSTR]
    user.UnhookWindowsHookEx.argtypes = [wintypes.HHOOK]

    def activated(code: int, window: int, extra: int) -> int:
        if code == 5:  # HCBT_ACTIVATE
            for number, label in labels.items():
                user.SetDlgItemTextW(window, number, label)
        return user.CallNextHookEx(None, code, window, extra)

    procedure = kind(activated)
    hook = user.SetWindowsHookExW(5, procedure, None, ctypes.windll.kernel32.GetCurrentThreadId())  # WH_CBT
    try:
        yield
    finally:
        if hook:
            user.UnhookWindowsHookEx(hook)


def claim(port: int) -> bool:
    """Whether this is the first instance for the port. The mutex lives as long as the process."""
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateMutexW.restype = ctypes.c_void_p
    kernel.CreateMutexW(None, False, f"Local\\Ghessesaz-{port}")
    return ctypes.get_last_error() != 183  # ERROR_ALREADY_EXISTS


def listen(port: int) -> socket.socket | None:
    """The engine's socket, or None when another program has the port. The port never changes by itself:
    the browser keeps the stories under the address, port included."""
    bound = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    if sys.platform != "win32":  # there it would share the port with the other program instead
        bound.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        bound.bind(("127.0.0.1", port))
    except OSError as error:
        bound.close()
        print(f"port {port}: {error}")
        return None
    return bound


def default_browser() -> str | None:
    """The program that opens http addresses."""
    size = ctypes.c_uint32(1024)
    found = ctypes.create_unicode_buffer(size.value)
    # ASSOCF_IS_PROTOCOL, ASSOCSTR_EXECUTABLE
    failed = ctypes.windll.shlwapi.AssocQueryStringW(0x1000, 2, "http", "open", found, ctypes.byref(size))
    return None if failed else found.value


def edge() -> str | None:
    """Every Windows 10 and 11 has it, whatever the default browser is."""
    import winreg

    for root in (winreg.HKEY_LOCAL_MACHINE, winreg.HKEY_CURRENT_USER):
        try:
            found = winreg.QueryValue(root, r"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe")
        except OSError:
            continue
        if found and Path(found.strip('"')).exists():
            return found.strip('"')
    return None


def app_window_command(address: str, browser: str | None, spare: str | None = None) -> list[str] | None:
    """A browser with a window of its own. The default one shares the storage of its tabs; the spare one does not."""
    if browser and Path(browser.replace("\\", "/")).name.lower() in CHROMIUM:
        return [browser, f"--app={address}"]
    return [spare, f"--app={address}"] if spare else None


def focus_window() -> bool:
    """Brings an open app window forward. A browser tab has the browser's name in its title and does not count."""
    from ctypes import wintypes

    user = ctypes.WinDLL("user32")
    found: list[int] = []
    callback = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def look(window: int, _: int) -> bool:
        kind, title = ctypes.create_unicode_buffer(64), ctypes.create_unicode_buffer(64)
        user.GetClassNameW(window, kind, 64)
        user.GetWindowTextW(window, title, 64)
        if user.IsWindowVisible(window) and kind.value.startswith("Chrome_WidgetWin") and title.value == TITLE:
            found.append(window)
            return False
        return True

    user.EnumWindows(callback(look), 0)
    if not found:
        return False
    window = wintypes.HWND(found[0])
    if user.IsIconic(window):
        user.ShowWindow(window, 9)  # SW_RESTORE
    user.SetForegroundWindow(window)  # without the right to, Windows flashes it; a second window would be worse
    return True


def start_browser(command: list[str]) -> None:
    # The packaged program points Windows at its own DLLs; a program started from it must not inherit that.
    ctypes.windll.kernel32.SetDllDirectoryW(None)
    try:
        # Not in the program's folder, which the browser would then hold against an uninstall.
        subprocess.Popen(command, cwd=Path(command[0]).parent, close_fds=True)
    finally:
        if packed := getattr(sys, "_MEIPASS", None):
            ctypes.windll.kernel32.SetDllDirectoryW(packed)


def open_page(address: str) -> None:
    try:
        if focus_window():
            return
        browser = default_browser()
        if command := app_window_command(address, browser, edge()):
            start_browser(command)
            # Another browser than the user's own: the stories made there are not in this window.
            if browser and command[0] != browser and first_time("other-browser"):
                tell(OTHER_BROWSER.format(address=address), news=True)
            return
    except OSError:
        traceback.print_exc()
    if not webbrowser.open(address):
        tell(NO_BROWSER.format(address=address))


def first_time(what: str) -> bool:
    """True once for each thing that is told only once."""
    mark = data_folder() / what
    if mark.exists():
        return False
    try:
        mark.touch()
    except OSError:
        return False
    return True


def run(port: int, show: bool, make_app: Callable[[], Any], is_running: Callable[[str], bool]) -> None:
    """The whole life of the installed program. Without show (--no-browser) no window and no message appears."""
    start_log()
    try:
        _run(port, show, make_app, is_running)
    except Exception:
        traceback.print_exc()
        if show:
            tell(FAILED.format(log=log_file()))
        raise SystemExit(1) from None


def _run(port: int, show: bool, make_app: Callable[[], Any], is_running: Callable[[str], bool]) -> None:
    address = f"http://127.0.0.1:{port}"
    first = claim(port)
    if not first:  # a second click, perhaps while the first is still starting
        deadline = time.monotonic() + START_SECONDS
        while not is_running(address) and time.monotonic() < deadline:
            time.sleep(0.5)
    if is_running(address):
        print(f"Ghessesaz is already running: {address}")
        if show:
            open_page(address)
        return
    if not first:
        if show:
            tell(NO_ANSWER)
        return
    while not (bound := listen(port)):
        if not show or not tell(PORT_TAKEN.format(port=port), retry=True):
            raise SystemExit(1)
    serve(bound, address, show, make_app())


def serve(bound: socket.socket, address: str, show: bool, app: Any) -> None:
    """The engine on a thread of its own; the icon beside the clock on the main one until «خروج»."""
    from .tray import Tray

    server = uvicorn.Server(uvicorn.Config(app, log_level="warning", timeout_graceful_shutdown=3))
    engine = threading.Thread(target=server.run, kwargs={"sockets": [bound]}, daemon=True)
    tray = Tray(
        NAME,
        [("باز کردن قصه‌ساز", lambda: open_page(address)), ("گزارش خطا", lambda: os.startfile(log_file())), None],
        "خروج",
    )
    engine.start()

    def when_started() -> None:
        while engine.is_alive() and not server.started:
            time.sleep(0.05)
        if not engine.is_alive():
            tray.close()
            return
        print(f"Ghessesaz: {address}")
        if show:
            open_page(address)
            if first_time("welcomed"):
                tray.notify(FIRST_TIME)

    threading.Thread(target=when_started, daemon=True).start()
    tray.loop()
    died = not engine.is_alive()
    server.should_exit = True
    engine.join(10)
    if died:
        raise RuntimeError("the engine stopped by itself")
    print("Ghessesaz: closed")
