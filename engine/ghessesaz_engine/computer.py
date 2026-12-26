"""This computer: where the user's documents are, and programs that answer on it."""

from __future__ import annotations

import ctypes
import sys
import urllib.request
from pathlib import Path


def documents() -> Path:
    """The user's Documents folder, also where Windows moved it (another drive, OneDrive)."""
    if sys.platform == "win32":
        found = ctypes.create_unicode_buffer(260)
        if ctypes.windll.shell32.SHGetFolderPathW(None, 5, None, 0, found) == 0:  # 5: CSIDL_PERSONAL
            return Path(found.value)
    return Path.home() / "Documents"


# A proxy of the system has no business with an address of this computer, nor with the token sent to it.
ask = urllib.request.build_opener(urllib.request.ProxyHandler({})).open
