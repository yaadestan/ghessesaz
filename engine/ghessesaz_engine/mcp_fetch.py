"""Fetches a sound that a tool was given as a link: over https, from the open internet only, also after redirects."""

from __future__ import annotations

import http.client
import ipaddress
import socket
import ssl
import time
from pathlib import PurePosixPath
from urllib.parse import unquote, urljoin, urlsplit

HOPS = 5
PATIENCE = 30  # seconds for the whole download; the call that needs it has to be answered as well


class Unfetched(Exception):
    """Told to the agent as it is. Never holds the link, which can carry a key."""


def public_address(host: str, port: int) -> str:
    """An address of the host, when all of them are out on the internet."""
    try:
        found = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except OSError as error:
        raise Unfetched(f"«{host}» was not found.") from error
    for entry in found:
        address = ipaddress.ip_address(entry[4][0].split("%")[0])
        address = getattr(address, "ipv4_mapped", None) or address
        if not address.is_global or address.is_multicast:
            raise Unfetched(
                f"«{host}» is an address of this computer or a private network, which is not read. "
                "Download the file and give its path instead."
            )
    return found[0][4][0]


class Pinned(http.client.HTTPSConnection):
    """Connects to the address that was checked, so that the name cannot point elsewhere the second time."""

    def connect(self) -> None:
        sock = socket.create_connection((public_address(self.host, self.port), self.port), self.timeout)
        self.sock = ssl.create_default_context().wrap_socket(sock, server_hostname=self.host)


def fetch(url: str, largest: int) -> tuple[bytes, str]:
    """The file behind a link and a name for it."""
    deadline = time.monotonic() + PATIENCE
    for _ in range(HOPS):
        parts = urlsplit(url)
        if parts.scheme != "https" or not parts.hostname or parts.username:
            raise Unfetched("Only https links are read.")
        connection = Pinned(parts.hostname, parts.port or 443, timeout=15)
        try:
            path = (parts.path or "/") + (f"?{parts.query}" if parts.query else "")
            connection.request("GET", path, headers={"User-Agent": "ghessesaz", "Accept": "audio/*, */*"})
            response = connection.getresponse()
            if response.status in (301, 302, 303, 307, 308):
                url = urljoin(url, response.headers.get("location", ""))
                continue
            if response.status != 200:
                raise Unfetched(f"The link answered {response.status}; it may have expired. Ask for a new one.")
            if "text/html" in response.headers.get("content-type", ""):
                raise Unfetched("The link is a web page, not a sound. Give the link of the file itself, or its path.")
            blocks, size = [], 0
            while block := response.read(65536):
                size += len(block)
                if size > largest:
                    raise Unfetched(f"The file is larger than {largest // 1_000_000} MB.")
                if time.monotonic() > deadline:
                    raise Unfetched("The download took too long. Download the file and give its path instead.")
                blocks.append(block)
            return b"".join(blocks), PurePosixPath(unquote(parts.path)).name[:80] or "sound"
        except (OSError, http.client.HTTPException) as error:
            raise Unfetched(f"The link could not be read ({type(error).__name__}).") from error
        finally:
            connection.close()
    raise Unfetched("The link redirects too often.")
