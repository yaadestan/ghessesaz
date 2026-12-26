import asyncio
import base64
import io
import json

import pytest
from fastapi.testclient import TestClient

from ghessesaz_engine import mcp_fetch
from ghessesaz_engine.api import create_app
from ghessesaz_engine.mcp_fetch import Unfetched, fetch
from ghessesaz_engine.mcp_hub import Hub, Refused, State, downloaded, readable, safe_name
from ghessesaz_engine.models import ModelStore

TOOL = {"name": "story_list", "title": "List", "description": "d", "inputSchema": {"type": "object"}, "readOnly": True}
CATALOG = {
    "version": "1",
    "instructions": "do",
    "tools": [TOOL, {**TOOL, "name": "guide", "engine": True, "inputSchema": {"type": "object", "properties": {"topic": {}}}}],
    "guide": {"workflow": "# how"},
    "prompts": [
        {"name": "make_story", "description": "d", "arguments": [{"name": "idea", "required": True}], "text": "About {idea}"}
    ],
}
HERE = "http://127.0.0.1:7870"
PAGE = {"origin": HERE}
MODERN = "2026-07-28"


@pytest.fixture
def client(tmp_path):
    page = tmp_path / "page"
    page.mkdir()
    (page / "mcp.json").write_text(json.dumps(CATALOG), encoding="utf-8")
    (page / "index.html").write_text("page")
    return TestClient(create_app(ModelStore(tmp_path / "models", {"model": "unused"}), None, page), base_url=HERE)


def token():
    return {"authorization": f"Bearer {State().token}"}


def rpc(client, method, params=None, headers=None, identifier=1):
    message = {"jsonrpc": "2.0", "method": method, "params": params or {}, **({"id": identifier} if identifier else {})}
    return client.post("/mcp", json=message, headers={**token(), **(headers or {})})


def modern(client, method, params=None, **headers):
    meta = {"io.modelcontextprotocol/protocolVersion": MODERN, "io.modelcontextprotocol/clientInfo": {"name": "test"}}
    name = (params or {}).get("name") or (params or {}).get("uri")
    sent = {"mcp-protocol-version": MODERN, "mcp-method": method, **({"mcp-name": name} if name else {}), **headers}
    return rpc(client, method, {**(params or {}), "_meta": meta}, sent)


def test_a_client_of_the_earlier_protocol_starts_with_initialize(client):
    started = rpc(client, "initialize", {"protocolVersion": "2025-06-18", "clientInfo": {"name": "old"}}).json()["result"]
    assert started["protocolVersion"] == "2025-06-18" and started["instructions"] == "do"
    assert rpc(client, "notifications/initialized", identifier=None).status_code == 202
    tools = rpc(client, "tools/list").json()["result"]["tools"]
    assert [tool["name"] for tool in tools] == ["story_list", "guide"] and "engine" not in tools[1]
    said = rpc(client, "tools/call", {"name": "guide"}).json()["result"]
    assert said == {"content": [{"type": "text", "text": "# how"}], "isError": False}


def test_the_stateless_protocol(client):
    found = modern(client, "server/discover").json()["result"]
    assert found["resultType"] == "complete" and MODERN in found["supportedVersions"] and found["cacheScope"] == "private"
    assert (
        modern(client, "resources/read", {"uri": "ghessesaz://guide/workflow"}).json()["result"]["contents"][0]["text"] == "# how"
    )
    prompt = modern(client, "prompts/get", {"name": "make_story", "arguments": {"idea": "a fox"}}).json()["result"]
    assert prompt["messages"][0]["content"]["text"] == "About a fox"
    wrong = modern(client, "tools/list", **{"mcp-method": "tools/call"})
    assert wrong.status_code == 400 and wrong.json()["error"]["code"] == -32020
    assert modern(client, "nothing/here").status_code == 404
    future = rpc(
        client,
        "tools/list",
        {"_meta": {"io.modelcontextprotocol/protocolVersion": "2099-01-01"}},
        {"mcp-protocol-version": "2099-01-01", "mcp-method": "tools/list"},
    )
    assert future.status_code == 400 and future.json()["error"]["code"] == -32022
    name = f"=?base64?{base64.b64encode(b'guide').decode()}?="
    assert modern(client, "tools/call", {"name": "guide"}, **{"mcp-name": name}).status_code == 200


def test_who_may_not_reach_the_tools(client):
    message = {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}
    assert client.post("/mcp", json=message).status_code == 401
    assert client.post("/mcp", json=message, headers={"authorization": "Bearer wrong"}).status_code == 401
    assert client.post("/mcp", json=message, headers={**token(), "origin": "https://example.com"}).status_code == 403
    assert client.post("/mcp", json=message, headers={**token(), "origin": "http://localhost:3000"}).status_code == 403
    assert client.post("/mcp", json=message, headers={**token(), "host": "example.com"}).status_code == 400
    assert client.get("/mcp", headers=token()).status_code == 405


@pytest.mark.parametrize("route", ["poll", "reply", "leave", "info", "folder", "file/x", "export/x?name=a.mp3"])
def test_only_the_studio_page_has_the_page_routes(client, route):
    for headers in ({}, {"origin": "http://localhost:3000"}, {"origin": "https://example.com"}, token()):
        assert client.post(f"/api/mcp/{route}", json={"page": "p"}, headers=headers).status_code == 403


def test_without_a_page_the_agent_is_told_what_to_do(client):
    said = rpc(client, "tools/call", {"name": "story_list"}).json()["result"]
    assert said["isError"] and "switch" in said["content"][0]["text"]


def test_the_page_learns_the_token_and_chooses_the_folder(client, tmp_path):
    info = client.post("/api/mcp/info", headers=PAGE).json()
    assert info["token"] == State().token and info["url"].endswith("/mcp")
    chosen = client.post("/api/mcp/folder", json={"folder": str(tmp_path / "out")}, headers=PAGE).json()
    assert chosen["folder"] == str(tmp_path / "out")
    for bad in ("relative", "\\\\server\\share", tmp_path.anchor):
        assert client.post("/api/mcp/folder", json={"folder": str(bad)}, headers=PAGE).status_code == 422


def test_a_call_goes_to_the_page_and_its_files_stay_in_their_places(tmp_path):
    state = State(tmp_path / "home")
    state.folder = tmp_path / "out"
    hub = Hub(state)
    clip = tmp_path / "clip.wav"
    clip.write_bytes(b"RIFF0000WAVE")
    tool = {"name": "cast_set", "files": {"clip_path": "audio"}, "writes": True}

    async def never():
        return False

    async def scenario():
        assert (await hub.poll("first", True, never))["active"]
        assert (await hub.poll("second", True, never))["active"]
        polling = asyncio.create_task(hub.poll("second", False, never))
        calling = asyncio.create_task(hub.relay(tool, {"clip_path": str(clip)}, "test"))
        [sent] = (await polling)["calls"]
        assert hub.files[sent["files"]["clip_path"]["ticket"]] == clip

        async def body():
            yield b"sound"

        first = await hub.export(sent["upload"], "../../story?.mp3", body())
        again = await hub.export(sent["upload"], "../../story?.mp3", body())
        assert first == tmp_path / "out" / "story.mp3" and again.name == "story (2).mp3"
        with pytest.raises(Refused):
            await hub.export("no such ticket", "a.mp3", body())
        hub.reply("first", sent["id"], True, "from the wrong page")
        hub.reply("second", sent["id"], True, "done")
        assert await calling == (True, "done")
        assert not hub.files
        hub.leave("second")
        assert hub.active() == "first"
        refused = await hub.relay(tool, {"clip_path": str(tmp_path / "home" / "agent.json")}, "test")
        assert not refused[0] and "files are read" in refused[1]

    asyncio.run(scenario())


def test_only_named_sounds_and_backups_are_read(tmp_path):
    secret = tmp_path / "secret.wav"
    secret.write_text("password=1")
    for path in ("clip.wav", str(secret), str(tmp_path / "none.wav"), "\\\\server\\share\\a.wav"):
        with pytest.raises(Refused):
            readable(path, "audio")


@pytest.mark.parametrize(("given", "written"), [("..\\..\\a.MP3", "a.mp3"), ("con.wav", "_con.wav"), (" .x.srt", "x.srt")])
def test_export_names_have_no_folders(given, written):
    assert safe_name(given) == written


@pytest.mark.parametrize("name", ["run.exe", "a.bat", "noending", "a.mp3.lnk"])
def test_no_other_kind_of_file_is_written(name):
    with pytest.raises(Refused):
        safe_name(name)


@pytest.mark.parametrize(
    "url",
    [
        "http://example.com/a.mp3",
        "https://127.0.0.1/a.mp3",
        "https://localhost:7870/a.mp3",
        "https://192.168.1.1/a.mp3",
        "https://169.254.169.254/latest",
        "https://[::1]/a.mp3",
        "https://[::ffff:10.0.0.1]/a.mp3",
        "https://user@example.com/a.mp3",
    ],
)
def test_links_to_this_computer_or_a_private_network_are_not_read(url):
    with pytest.raises(Unfetched):
        fetch(url, 1000)


class Answer:
    def __init__(self, status, headers, body=b""):
        self.status, self.headers, self.body = status, headers, io.BytesIO(body)

    def read(self, size):
        return self.body.read(size)


def serve(monkeypatch, *answers):
    """Lets the links answer without a network; the address of each host is still checked."""
    left = list(answers)
    monkeypatch.setattr(mcp_fetch.Pinned, "request", lambda self, *_, **__: mcp_fetch.public_address(self.host, 443))
    monkeypatch.setattr(mcp_fetch.Pinned, "getresponse", lambda self: left.pop(0))
    monkeypatch.setattr(
        mcp_fetch.socket,
        "getaddrinfo",
        lambda host, port, **_: [(2, 1, 6, "", ("10.0.0.5" if host == "inside.test" else "93.184.216.34", port))],
    )


def test_a_redirect_into_a_private_network_is_not_followed(monkeypatch):
    serve(monkeypatch, Answer(302, {"location": "https://inside.test/secret"}))
    with pytest.raises(Unfetched, match="private network"):
        fetch("https://outside.test/a.mp3", 1000)


def test_only_a_sound_of_a_fair_size_is_taken(monkeypatch, tmp_path):
    serve(monkeypatch, Answer(200, {"content-type": "audio/mpeg"}, b"ID3" + bytes(20)))
    file, name = downloaded("https://outside.test/path/take%201.mp3?key=secret", tmp_path)
    assert name == "take 1.mp3" and file.read_bytes().startswith(b"ID3")
    serve(monkeypatch, Answer(200, {"content-type": "text/html"}, b"<html>"))
    with pytest.raises(Refused, match="web page"):
        downloaded("https://outside.test/a", tmp_path)
    serve(monkeypatch, Answer(200, {"content-type": "application/octet-stream"}, b"password=1"))
    with pytest.raises(Refused, match="not a sound"):
        downloaded("https://outside.test/a", tmp_path)
    serve(monkeypatch, Answer(200, {}, bytes(2000)))
    with pytest.raises(Unfetched, match="larger"):
        fetch("https://outside.test/a", 1000)


def test_a_link_with_persian_letters_is_asked_as_servers_expect(monkeypatch):
    asked = []
    serve(monkeypatch, Answer(302, {"location": "/صدا.mp3".encode().decode("latin-1")}), Answer(200, {}, b"ID3"))
    monkeypatch.setattr(mcp_fetch.Pinned, "request", lambda self, method, path, **_: asked.append(path))
    assert fetch("https://outside.test/قصه/a%20b.mp3?نام=1", 1000)[1] == "صدا.mp3"
    assert asked == ["/%D9%82%D8%B5%D9%87/a%20b.mp3?%D9%86%D8%A7%D9%85=1", "/%D8%B5%D8%AF%D8%A7.mp3"]
    with pytest.raises(Unfetched, match="not a link"):
        fetch("https://outside.test:port/a.mp3", 1000)
