"""An icon beside the clock with a menu, by the Win32 API, so that the program needs no other library for it.

The hidden window behind it is also how --quit and the installer ask a running program to close.
"""

from __future__ import annotations

import ctypes
import sys
import traceback
from collections.abc import Callable
from ctypes import wintypes

CLASS = "GhessesazTray"
WM_DESTROY, WM_CLOSE, WM_QUERYENDSESSION, WM_ENDSESSION, WM_NULL = 0x2, 0x10, 0x11, 0x16, 0x0
WM_LBUTTONUP, WM_RBUTTONUP = 0x202, 0x205
WM_ICON = 0x8000 + 1  # WM_APP: what happens to the icon
BALLOON_CLICKED = 0x405
ADD, CHANGE, DELETE = 0, 1, 2

_user = ctypes.WinDLL("user32", use_last_error=True)
_shell = ctypes.WinDLL("shell32", use_last_error=True)
_kernel = ctypes.WinDLL("kernel32", use_last_error=True)

_PROCEDURE = ctypes.WINFUNCTYPE(ctypes.c_ssize_t, wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)


class _Class(ctypes.Structure):
    _fields_ = [
        ("style", wintypes.UINT),
        ("procedure", _PROCEDURE),
        ("class_extra", ctypes.c_int),
        ("window_extra", ctypes.c_int),
        ("instance", wintypes.HINSTANCE),
        ("icon", wintypes.HICON),
        ("cursor", wintypes.HANDLE),
        ("background", wintypes.HBRUSH),
        ("menu", wintypes.LPCWSTR),
        ("name", wintypes.LPCWSTR),
    ]


class _Icon(ctypes.Structure):
    """NOTIFYICONDATAW"""

    _fields_ = [
        ("size", wintypes.DWORD),
        ("window", wintypes.HWND),
        ("id", wintypes.UINT),
        ("flags", wintypes.UINT),
        ("message", wintypes.UINT),
        ("icon", wintypes.HICON),
        ("tip", wintypes.WCHAR * 128),
        ("state", wintypes.DWORD),
        ("state_mask", wintypes.DWORD),
        ("info", wintypes.WCHAR * 256),
        ("version", wintypes.UINT),
        ("info_title", wintypes.WCHAR * 64),
        ("info_flags", wintypes.DWORD),
        ("guid", ctypes.c_byte * 16),
        ("balloon_icon", wintypes.HICON),
    ]


def _declare(library: ctypes.WinDLL, name: str, result: type, *arguments: type) -> None:
    function = getattr(library, name)
    function.restype, function.argtypes = result, arguments


_declare(_kernel, "GetModuleHandleW", wintypes.HMODULE, wintypes.LPCWSTR)
_declare(_kernel, "OpenProcess", wintypes.HANDLE, wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
_declare(_kernel, "WaitForSingleObject", wintypes.DWORD, wintypes.HANDLE, wintypes.DWORD)
_declare(_kernel, "TerminateProcess", wintypes.BOOL, wintypes.HANDLE, wintypes.UINT)
_declare(_kernel, "CloseHandle", wintypes.BOOL, wintypes.HANDLE)
_declare(_user, "RegisterClassW", wintypes.ATOM, ctypes.POINTER(_Class))
_declare(
    _user,
    "CreateWindowExW",
    wintypes.HWND,
    *(wintypes.DWORD, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD),
    *(ctypes.c_int,) * 4,
    *(wintypes.HWND, wintypes.HMENU, wintypes.HINSTANCE, wintypes.LPVOID),
)
_declare(_user, "DefWindowProcW", ctypes.c_ssize_t, wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)
_declare(_user, "DestroyWindow", wintypes.BOOL, wintypes.HWND)
_declare(_user, "PostMessageW", wintypes.BOOL, wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)
_declare(_user, "PostQuitMessage", None, ctypes.c_int)
_declare(_user, "GetMessageW", wintypes.BOOL, ctypes.POINTER(wintypes.MSG), wintypes.HWND, wintypes.UINT, wintypes.UINT)
_declare(_user, "TranslateMessage", wintypes.BOOL, ctypes.POINTER(wintypes.MSG))
_declare(_user, "DispatchMessageW", ctypes.c_ssize_t, ctypes.POINTER(wintypes.MSG))
_declare(_user, "RegisterWindowMessageW", wintypes.UINT, wintypes.LPCWSTR)
_declare(_user, "CreatePopupMenu", wintypes.HMENU)
_declare(_user, "AppendMenuW", wintypes.BOOL, wintypes.HMENU, wintypes.UINT, ctypes.c_size_t, wintypes.LPCWSTR)
_declare(_user, "SetMenuDefaultItem", wintypes.BOOL, wintypes.HMENU, wintypes.UINT, wintypes.UINT)
_declare(
    _user,
    "TrackPopupMenu",
    wintypes.BOOL,
    *(wintypes.HMENU, wintypes.UINT, ctypes.c_int, ctypes.c_int, ctypes.c_int, wintypes.HWND, wintypes.LPVOID),
)
_declare(_user, "DestroyMenu", wintypes.BOOL, wintypes.HMENU)
_declare(_user, "GetCursorPos", wintypes.BOOL, ctypes.POINTER(wintypes.POINT))
_declare(_user, "SetForegroundWindow", wintypes.BOOL, wintypes.HWND)
_declare(_user, "FindWindowExW", wintypes.HWND, wintypes.HWND, wintypes.HWND, wintypes.LPCWSTR, wintypes.LPCWSTR)
_declare(_user, "GetWindowThreadProcessId", wintypes.DWORD, wintypes.HWND, ctypes.POINTER(wintypes.DWORD))
_declare(_user, "LoadIconW", wintypes.HICON, wintypes.HINSTANCE, ctypes.c_void_p)
_declare(_shell, "Shell_NotifyIconW", wintypes.BOOL, wintypes.DWORD, ctypes.POINTER(_Icon))
_declare(
    _shell,
    "ExtractIconExW",
    wintypes.UINT,
    *(wintypes.LPCWSTR, ctypes.c_int, ctypes.POINTER(wintypes.HICON), ctypes.POINTER(wintypes.HICON), wintypes.UINT),
)

Item = tuple[str, Callable[[], None]] | None  # None is a line between


class Tray:
    """Made and run on one thread; close() and notify() may be called from others."""

    def __init__(self, name: str, items: list[Item], quit_label: str):
        self.items = [*items, (quit_label, self.close)]
        self._name = name
        self._taskbar_created = _user.RegisterWindowMessageW("TaskbarCreated")
        self._procedure = _PROCEDURE(self._handle)  # kept, or Python would free it while Windows still calls it
        instance = _kernel.GetModuleHandleW(None)
        kind = _Class(procedure=self._procedure, instance=instance, name=CLASS)
        _user.RegisterClassW(ctypes.byref(kind))  # fails harmlessly when this process registered it before
        # A hidden top-level window, not a message-only one: it must hear of a new taskbar and of the shutdown.
        self.window = _user.CreateWindowExW(0, CLASS, name, 0, 0, 0, 0, 0, None, None, instance, None)
        if not self.window:
            raise ctypes.WinError(ctypes.get_last_error())
        small = wintypes.HICON()
        _shell.ExtractIconExW(sys.executable, 0, None, ctypes.byref(small), 1)
        self._icon = small.value or _user.LoadIconW(None, 32512)  # IDI_APPLICATION
        self._notify_shell(ADD)

    def _notify_shell(self, action: int, info: str = "") -> None:
        data = _Icon(size=ctypes.sizeof(_Icon), window=self.window, id=1, message=WM_ICON, icon=self._icon, tip=self._name)
        data.flags = 0x1 | 0x2 | 0x4  # message, icon, tip
        if info:
            data.flags |= 0x10
            data.info, data.info_title = info, self._name
        _shell.Shell_NotifyIconW(action, ctypes.byref(data))  # fails without a taskbar, and the program goes on

    def notify(self, text: str) -> None:
        self._notify_shell(CHANGE, text)

    def close(self) -> None:
        _user.PostMessageW(self.window, WM_CLOSE, 0, 0)

    def loop(self) -> None:
        message = wintypes.MSG()
        while _user.GetMessageW(ctypes.byref(message), None, 0, 0) > 0:
            _user.TranslateMessage(ctypes.byref(message))
            _user.DispatchMessageW(ctypes.byref(message))

    def _choose(self, number: int) -> None:
        """Runs the item of this number, counted from 1 as the menu does."""
        if 0 < number <= len(self.items) and (item := self.items[number - 1]):
            try:
                item[1]()
            except Exception:
                traceback.print_exc()

    def _menu(self) -> None:
        menu = _user.CreatePopupMenu()
        for number, item in enumerate(self.items, 1):
            if item:
                _user.AppendMenuW(menu, 0x2000 | 0x4000, number, item[0])  # right to left
            else:
                _user.AppendMenuW(menu, 0x800, 0, None)  # a line
        _user.SetMenuDefaultItem(menu, 1, 0)
        point = wintypes.POINT()
        _user.GetCursorPos(ctypes.byref(point))
        _user.SetForegroundWindow(self.window)  # or the menu stays when the user clicks elsewhere
        # Return the number, right button, laid out right to left.
        number = _user.TrackPopupMenu(menu, 0x100 | 0x2 | 0x8000, point.x, point.y, 0, self.window, None)
        _user.PostMessageW(self.window, WM_NULL, 0, 0)
        _user.DestroyMenu(menu)
        self._choose(number)

    def _handle(self, window: int, message: int, first: int, second: int) -> int:
        if message == WM_ICON:
            if second in (WM_LBUTTONUP, BALLOON_CLICKED):
                self._choose(1)
            elif second == WM_RBUTTONUP:
                self._menu()
            return 0
        if message == self._taskbar_created:  # Explorer started again and forgot the icon
            self._notify_shell(ADD)
            return 0
        if message == WM_QUERYENDSESSION:
            return 1
        if message == WM_CLOSE or (message == WM_ENDSESSION and first):
            _user.DestroyWindow(window)
            return 0
        if message == WM_DESTROY:
            self._notify_shell(DELETE)
            _user.PostQuitMessage(0)
            return 0
        return _user.DefWindowProcW(window, message, first, second)


def quit_running(seconds: float = 10) -> int:
    """Asks every running program to close and waits; one that does not is ended. Returns how many there were."""
    processes = []
    window = None
    while window := _user.FindWindowExW(None, window, CLASS, None):
        process = wintypes.DWORD()
        _user.GetWindowThreadProcessId(window, ctypes.byref(process))
        handle = _kernel.OpenProcess(0x100000 | 0x1, False, process.value)  # to wait for it and to end it
        processes.append((window, handle))
    for window, _ in processes:
        _user.PostMessageW(window, WM_CLOSE, 0, 0)
    for _, handle in processes:
        if handle:
            if _kernel.WaitForSingleObject(handle, int(seconds * 1000)) != 0:
                _kernel.TerminateProcess(handle, 1)
                _kernel.WaitForSingleObject(handle, 5000)
            _kernel.CloseHandle(handle)
    return len(processes)
