"""The Model Context Protocol over plain JSON, for this server only. The tools and texts come from the page's catalog (mcp.json).

Both eras of the protocol are served: the stateless one of 2026-07-28, where every request says its version, and the
earlier ones that start with `initialize`. Answers are single JSON objects; nothing is streamed and no session is kept.
"""

from __future__ import annotations

import base64
import json
from collections.abc import Awaitable, Callable, Mapping
from pathlib import Path
from typing import Any

MODERN = "2026-07-28"
LEGACY = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"]
META = "io.modelcontextprotocol/"
SERVER = {"name": "ghessesaz", "title": "قصه‌ساز", "version": "1.0.0"}
CAPABILITIES: dict[str, dict] = {"tools": {}, "resources": {}, "prompts": {}}
# The method whose parameter is repeated in the Mcp-Name header.
NAMED = {"tools/call": "name", "prompts/get": "name", "resources/read": "uri"}
CACHEABLE = {"server/discover", "tools/list", "resources/list", "resources/templates/list", "resources/read", "prompts/list"}
GUIDE = "ghessesaz://guide/"

# Calls a tool; returns whether it worked and what it said.
Call = Callable[[dict, dict, str], Awaitable[tuple[bool, Any]]]


class Fault(Exception):
    def __init__(self, code: int, message: str, status: int = 200, data: dict | None = None):
        super().__init__(message)
        self.code, self.status, self.data = code, status, data


class Catalog:
    """mcp.json of the built page; read again when the page was built again."""

    def __init__(self, page: Path | None):
        self.file = page / "mcp.json" if page else None
        self._read: tuple[float, dict] | None = None

    def load(self) -> dict:
        if not self.file or not self.file.exists():
            raise Fault(-32603, "The page is not built, so there are no tools: run `npm run build` in web.")
        changed = self.file.stat().st_mtime
        if not self._read or self._read[0] != changed:
            self._read = changed, json.loads(self.file.read_text(encoding="utf-8"))
        return self._read[1]

    def tool(self, name: str) -> dict:
        for tool in self.load()["tools"]:
            if tool["name"] == name:
                return tool
        raise Fault(-32602, f"Unknown tool: {name}")


def public_tool(tool: dict) -> dict:
    read_only = bool(tool.get("readOnly"))
    return {
        "name": tool["name"],
        "title": tool["title"],
        "description": tool["description"],
        "inputSchema": tool["inputSchema"],
        "annotations": {"readOnlyHint": read_only, "openWorldHint": False, **({} if read_only else {"destructiveHint": False})},
    }


def header_value(value: str) -> str:
    """Decodes the form that the specification uses for values that a header cannot hold."""
    if value.startswith("=?base64?") and value.endswith("?="):
        try:
            return base64.b64decode(value[9:-2], validate=True).decode()
        except ValueError:
            return value
    return value


def name_in(client: object) -> str | None:
    return client.get("name") if isinstance(client, dict) else None


class Protocol:
    def __init__(self, catalog: Catalog, call: Call):
        self.catalog = catalog
        self.call = call
        self.client = "دستیار"  # the name the last legacy client gave

    async def answer(self, message: Any, headers: Mapping[str, str] | None = None) -> tuple[int, dict | None]:
        """The HTTP status and the JSON-RPC reply; no reply to notifications. Without headers, as over stdio, none are checked."""
        if not isinstance(message, dict) or message.get("jsonrpc") != "2.0" or not isinstance(message.get("method"), str):
            return 400, {"jsonrpc": "2.0", "id": None, "error": {"code": -32600, "message": "Expected one JSON-RPC 2.0 message."}}
        if "id" not in message:
            return 202, None
        params = message.get("params") or {}
        try:
            if not isinstance(params, dict):
                raise Fault(-32602, "params must be an object")
            meta = params.get("_meta") if isinstance(params.get("_meta"), dict) else {}
            version = meta.get(META + "protocolVersion")
            if headers is not None:
                self._check(headers, message["method"], params, version)
            modern = version is not None
            if modern and version != MODERN:
                data = {"supported": [MODERN, *LEGACY], "requested": version}
                raise Fault(-32022, "Unsupported protocol version", 400, data)
            result = await self._run(message["method"], params, meta, modern)
            if modern:
                result = {"resultType": "complete", **result, "_meta": {META + "serverInfo": SERVER}}
                if message["method"] in CACHEABLE:
                    result |= {"ttlMs": 60_000, "cacheScope": "private"}
            return 200, {"jsonrpc": "2.0", "id": message["id"], "result": result}
        except Fault as fault:
            error = {"code": fault.code, "message": str(fault), **({"data": fault.data} if fault.data else {})}
            return fault.status, {"jsonrpc": "2.0", "id": message["id"], "error": error}

    def _check(self, headers: Mapping[str, str], method: str, params: dict, version: str | None) -> None:
        told = headers.get("mcp-protocol-version")
        if version is None:
            if told and told not in LEGACY and told != MODERN:
                raise Fault(-32022, "Unsupported protocol version", 400, {"supported": [MODERN, *LEGACY], "requested": told})
            if told != MODERN:
                return
        wanted = {"mcp-protocol-version": version, "mcp-method": method}
        if method in NAMED:
            wanted["mcp-name"] = params.get(NAMED[method])
        for name, value in wanted.items():
            found = headers.get(name)
            if found is None or header_value(found) != value:
                raise Fault(-32020, f"Header mismatch: {name} is missing or differs from the body", 400)

    async def _run(self, method: str, params: dict, meta: dict, modern: bool) -> dict:
        if method == "initialize" and not modern:
            asked = params.get("protocolVersion")
            self.client = name_in(params.get("clientInfo")) or self.client
            return {
                "protocolVersion": asked if asked in LEGACY else LEGACY[0],
                "capabilities": CAPABILITIES,
                "serverInfo": SERVER,
                "instructions": self.catalog.load()["instructions"],
            }
        if method == "server/discover":
            return {
                "supportedVersions": [MODERN, *LEGACY],
                "capabilities": CAPABILITIES,
                "instructions": self.catalog.load()["instructions"],
            }
        if method == "ping" and not modern:
            return {}
        if method == "tools/list":
            return {"tools": [public_tool(tool) for tool in self.catalog.load()["tools"]]}
        if method == "tools/call":
            tool = self.catalog.tool(str(params.get("name")))
            arguments = params.get("arguments") or {}
            if not isinstance(arguments, dict):
                raise Fault(-32602, "arguments must be an object")
            client = name_in(meta.get(META + "clientInfo")) or self.client
            ok, said = await self.call(tool, arguments, str(client)[:60])
            text = said if isinstance(said, str) else json.dumps(said, ensure_ascii=False, separators=(",", ":"))
            return {"content": [{"type": "text", "text": text}], "isError": not ok}
        if method == "resources/list":
            topics = self.catalog.load()["guide"]
            return {
                "resources": [
                    {"uri": GUIDE + name, "name": name, "title": f"Guide: {name}", "mimeType": "text/markdown"} for name in topics
                ]
            }
        if method == "resources/templates/list":
            return {"resourceTemplates": []}
        if method == "resources/read":
            uri = str(params.get("uri"))
            text = self.catalog.load()["guide"].get(uri.removeprefix(GUIDE)) if uri.startswith(GUIDE) else None
            if text is None:
                raise Fault(-32602, f"Unknown resource: {uri}")
            return {"contents": [{"uri": uri, "mimeType": "text/markdown", "text": text}]}
        if method == "prompts/list":
            return {
                "prompts": [
                    {key: value for key, value in prompt.items() if key != "text"} for prompt in self.catalog.load()["prompts"]
                ]
            }
        if method == "prompts/get":
            prompt = next((p for p in self.catalog.load()["prompts"] if p["name"] == params.get("name")), None)
            given = params.get("arguments") or {}
            if not prompt or any(a["required"] and not given.get(a["name"]) for a in prompt["arguments"]):
                raise Fault(-32602, "Unknown prompt, or a required argument is missing")
            text = prompt["text"]
            for argument in prompt["arguments"]:
                text = text.replace("{" + argument["name"] + "}", str(given.get(argument["name"], "")))
            return {
                "description": prompt["description"],
                "messages": [{"role": "user", "content": {"type": "text", "text": text}}],
            }
        raise Fault(-32601, "Method not found", 404 if modern else 200)
