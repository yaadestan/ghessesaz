"""For clients that start their MCP servers as programs: passes each message on to the running engine.

    python -m ghessesaz_engine.mcp_stdio [--port 7870]        (packaged: ghessesaz --mcp-stdio)

Without the engine the tools are still listed, and each call says that the program has to be started.
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import json
import sys
import threading
import urllib.error
import urllib.request

from .__main__ import page_folder
from .computer import ask
from .mcp_hub import State
from .mcp_protocol import META, NAMED, Catalog, Protocol

PATIENCE = 90  # seconds; longer than the longest tool call


def header(value: str) -> str:
    plain = value.isascii() and value.isprintable() and value == value.strip() and not value.startswith("=?")
    return value if plain else f"=?base64?{base64.b64encode(value.encode()).decode()}?="


class Bridge:
    def __init__(self, port: int):
        self.url = f"http://127.0.0.1:{port}/mcp"
        self.version: str | None = None  # agreed by an earlier `initialize`

        async def absent(tool: dict, arguments: dict, client: str) -> tuple[bool, str]:
            return False, f"قصه‌ساز is not running. Ask the user to start it (it serves http://127.0.0.1:{port}/), then try again."

        self.offline = Protocol(Catalog(page_folder()), absent)

    def send(self, message: dict) -> dict | None:
        params = message.get("params") or {}
        version = (params.get("_meta") or {}).get(META + "protocolVersion")
        method = message.get("method", "")
        headers = {
            "content-type": "application/json",
            "accept": "application/json, text/event-stream",
            "authorization": f"Bearer {State().token}",
        }
        if version or self.version:
            headers["mcp-protocol-version"] = version or self.version
        if version:
            headers["mcp-method"] = method
            if method in NAMED:
                headers["mcp-name"] = header(str(params.get(NAMED[method], "")))
        request = urllib.request.Request(self.url, json.dumps(message).encode(), headers)
        try:
            with ask(request, timeout=PATIENCE) as response:
                body = response.read()
        except urllib.error.HTTPError as error:
            body = error.read()
            if error.code in (401, 403):
                problem = "The engine refused the token. Start the bridge as the user who runs قصه‌ساز."
                return {"jsonrpc": "2.0", "id": message.get("id"), "error": {"code": -32603, "message": problem}}
        except TimeoutError:
            problem = "No answer yet, and the work may still be done. Look with studio_status before you repeat it."
            return {"jsonrpc": "2.0", "id": message.get("id"), "error": {"code": -32603, "message": problem}}
        except OSError:
            return asyncio.run(self.offline.answer(message))[1]
        reply = json.loads(body) if body else None
        if reply and method == "initialize":
            self.version = reply.get("result", {}).get("protocolVersion")
        return reply


def main(arguments: list[str] | None = None) -> None:
    options = argparse.ArgumentParser(prog="ghessesaz --mcp-stdio")
    options.add_argument("--port", type=int, default=7870)
    bridge = Bridge(options.parse_args(arguments).port)
    writing = threading.Lock()

    def answer(line: bytes) -> None:
        try:
            message = json.loads(line)
        except ValueError:
            reply = {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Parse error"}}
        else:
            reply = bridge.send(message) if isinstance(message, dict) else None
        if reply:
            with writing:
                sys.stdout.buffer.write(json.dumps(reply, ensure_ascii=False).encode() + b"\n")
                sys.stdout.buffer.flush()

    threads = []
    for line in sys.stdin.buffer:
        if not line.strip():
            continue
        if b'"initialize"' in line:
            answer(line)  # what follows depends on the version it agrees on
            continue
        threads = [thread for thread in threads if thread.is_alive()]
        threads.append(threading.Thread(target=answer, args=(line,), daemon=True))
        threads[-1].start()
    for thread in threads:
        thread.join(PATIENCE)


if __name__ == "__main__":
    main()
