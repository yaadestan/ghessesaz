"""What every route asks of a request: that it comes from the studio page itself, and that it is not too large."""

from __future__ import annotations

from urllib.parse import urlsplit

from fastapi import HTTPException, Request


def same_origin(request: Request) -> bool:
    """Whether the request comes from a page of this very address; another server on this computer is another origin."""
    origin = request.headers.get("origin")
    return bool(origin) and urlsplit(origin).netloc == request.headers.get("host")


def other_origin(request: Request) -> bool:
    """Browsers name the origin of what a page of another address asks for; programs and plain links name none."""
    return "origin" in request.headers and not same_origin(request)


async def read_body(request: Request, limit: int) -> bytes:
    data = bytearray()
    async for block in request.stream():
        data += block
        if len(data) > limit:
            raise HTTPException(413, "too large")
    return bytes(data)
