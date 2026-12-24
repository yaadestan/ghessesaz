"""The routes of the MCP server: /mcp for agents, with a token, and /api/mcp/* for the studio page alone."""

from __future__ import annotations

import json
import secrets
import sys
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, JSONResponse

from .mcp_hub import Hub, Refused, State
from .mcp_protocol import Catalog, Fault, Protocol

LARGEST_MESSAGE = 2_000_000


def same_origin(request: Request) -> bool:
    """Whether the request comes from a page of this very address; another server on this computer is another origin."""
    origin = request.headers.get("origin")
    return bool(origin) and urlsplit(origin).netloc == request.headers.get("host")


async def body_of(request: Request) -> Any:
    size, blocks = 0, []
    async for block in request.stream():
        size += len(block)
        if size > LARGEST_MESSAGE:
            raise HTTPException(413, "the message is too large")
        blocks.append(block)
    try:
        return json.loads(b"".join(blocks))
    except ValueError as error:
        raise HTTPException(400, "expected JSON") from error


def stdio_command(port: int) -> dict:
    """How a client that starts its servers itself runs the bridge to this engine."""
    extra = [] if port == 7870 else ["--port", str(port)]
    if getattr(sys, "frozen", False):
        return {"command": sys.executable, "args": ["--mcp-stdio", *extra], "env": {}}
    engine = str(Path(__file__).resolve().parents[1])
    return {"command": sys.executable, "args": ["-m", "ghessesaz_engine.mcp_stdio", *extra], "env": {"PYTHONPATH": engine}}


def add_mcp(app: FastAPI, page: Path | None, state: State | None = None) -> Hub:
    state = state or State()
    hub = Hub(state)
    catalog = Catalog(page)

    def protocol_at(address: str) -> Protocol:
        async def call(tool: dict, arguments: dict, client: str) -> tuple[bool, Any]:
            return await hub.call(tool, arguments, client, address, catalog.load()["guide"])

        return Protocol(catalog, call)

    protocols: dict[str, Protocol] = {}

    @app.api_route("/mcp", methods=["GET", "POST", "DELETE"])
    async def mcp(request: Request) -> Response:
        # Browsers send their origin; no page of another address may talk to agents' tools.
        if request.headers.get("origin") and not same_origin(request):
            return Response(status_code=403)
        given = request.headers.get("authorization", "").removeprefix("Bearer ").strip()
        if not secrets.compare_digest(given.encode(), state.token.encode()):
            return JSONResponse(
                {"detail": "A token is needed: copy the connection command from the studio (the robot button)."},
                401,
                {"www-authenticate": "Bearer"},
            )
        if request.method != "POST":
            return Response(status_code=405, headers={"allow": "POST"})
        address = f"http://{request.headers['host']}/"
        protocol = protocols.setdefault(address, protocol_at(address))
        try:
            status, reply = await protocol.answer(await body_of(request), request.headers)
        except Fault as fault:
            status, reply = 200, {"jsonrpc": "2.0", "id": None, "error": {"code": fault.code, "message": str(fault)}}
        return Response(status_code=status) if reply is None else JSONResponse(reply, status)

    def page_only(request: Request) -> None:
        if not same_origin(request):
            raise HTTPException(403, "only the studio page")

    @app.post("/api/mcp/poll")
    async def poll(request: Request) -> dict:
        page_only(request)
        said = await body_of(request)
        return await hub.poll(str(said["page"]), bool(said.get("claim")), request.is_disconnected)

    @app.post("/api/mcp/reply")
    async def reply(request: Request) -> dict:
        page_only(request)
        # Results are small; files go by the export route.
        said = await body_of(request)
        hub.reply(str(said["page"]), str(said["id"]), bool(said["ok"]), said.get("result"))
        return {}

    @app.post("/api/mcp/leave")
    async def leave(request: Request) -> dict:
        page_only(request)
        hub.leave(str((await body_of(request))["page"]))
        return {}

    @app.post("/api/mcp/file/{ticket}")
    async def file(ticket: str, request: Request) -> FileResponse:
        page_only(request)
        if ticket not in hub.files:
            raise HTTPException(404, "no such file")
        return FileResponse(hub.files[ticket], media_type="application/octet-stream")

    @app.post("/api/mcp/export/{ticket}")
    async def export(ticket: str, name: str, request: Request) -> dict:
        page_only(request)
        try:
            return {"path": str(await hub.export(ticket, name, request.stream()))}
        except (Refused, OSError) as error:
            raise HTTPException(422, str(error)) from error

    def url_of(request: Request) -> tuple[str, int]:
        port = urlsplit(f"//{request.headers['host']}").port or 80
        # The dev server forwards here; agents connect to the engine itself.
        engine = request.scope.get("server") or ("127.0.0.1", port)
        return f"http://127.0.0.1:{engine[1] or port}/mcp", engine[1] or port

    @app.post("/api/mcp/info")
    def info(request: Request) -> dict:
        page_only(request)
        url, port = url_of(request)
        return {"url": url, "token": state.token, "folder": str(state.folder), "stdio": stdio_command(port)}

    @app.post("/api/mcp/folder")
    async def folder(request: Request) -> dict:
        page_only(request)
        try:
            state.choose_folder(str((await body_of(request))["folder"]))
        except Refused as refused:
            raise HTTPException(422, str(refused)) from refused
        return {"folder": str(state.folder)}

    return hub
