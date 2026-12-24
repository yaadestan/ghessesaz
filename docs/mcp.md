# AI assistants (MCP)

Claude Code, Claude Desktop, Codex, Cursor and other [MCP](https://modelcontextprotocol.io) clients can make and control a story in the program: the script, roles, moods, voices, pronunciation, the sound of the lines, takes, measurements, sounds and music, the timeline and every export. Everything happens in the studio page that the user has open, is seen there at once, and can be undone like the user's own work.

## Connecting

1. Start the program (installed, or `python -m ghessesaz_engine`) and leave its page open.
2. Press the robot button and turn on «دستیار اجازه دارد وصل شود». It is off until the user does this.
3. Copy the command shown there into the assistant.

| Client | What the page gives |
| --- | --- |
| Claude Code | `claude mcp add --transport http --scope user ghessesaz http://127.0.0.1:7870/mcp --header "Authorization: Bearer <token>"` |
| Cursor | `url` and `headers` for `mcp.json` |
| Codex | `url`, `http_headers` and `tool_timeout_sec` for `config.toml` |
| Claude Desktop | A `command` that starts the small stdio bridge (`ghessesaz --mcp-stdio`, or `python -m ghessesaz_engine.mcp_stdio`), which passes messages to the running engine and reads the token itself |

Both the current protocol (2026-07-28, stateless) and the earlier one with `initialize` (2025-11-25 and older) are spoken. It was tried with the official Python SDK 2.4.1 (HTTP and stdio) and the TypeScript SDK 1.32.3.

## Tools

| Group | Tools |
| --- | --- |
| Start | `studio_status`, `studio_open`, `guide` |
| Stories | `story_list`, `story_open`, `story_new` (script or backup), `story_delete`, `story_read`, `story_edit`, `history` |
| Writing and correcting | `script_brief`, `script_check`, `story_edit` |
| Voices | `cast_read`, `cast_set`, `cast_elevenlabs`, `pronunciation`, `settings` |
| Sound of the lines | `produce`, `progress`, `quality_report`, `takes`, `listen` |
| Sounds and mixing | `sounds`, `timeline_read`, `timeline_edit`, `export` |
| Sounds made elsewhere | `sound_order`, `add_sound` |

The server also gives `instructions`, the topics of `guide` as resources (`ghessesaz://guide/…`) and the prompts `make_story` and `with_elevenlabs`. The guide is built from the script prompts of the program and from `docs/knowledge`, so it changes with them.

A usual run: `guide` → write the script → `script_check` → `story_new` → `cast_read` / `cast_set` → `produce` a few lines → `progress` → `quality_report` → `takes`, `pronunciation` → `produce` the rest → `sounds`, `timeline_edit` → `export`, and the user listens.

Lines have short ids that stay the same while the line exists. One `story_edit` is one step to undo, and changes nothing when one of its operations is wrong. Long work returns at once; `progress` waits at most 50 seconds a call.

## Writing and correcting the text

`script_brief` gives the rules that the program itself gives to a writer, for the wanted age, length, tone, cast and sounds; the assistant writes the script and `story_new` takes it. `script_check` reports, for a draft or for the open story, each fault with its line, kind, severity and reason (format, mood, long or very short lines, pauses, a sound that the narrator speaks of and that is missing, names written two ways, words that Pokka misreads, unsure speakers), proposes a correction where a rule can, and lists what only a reader can judge (plot, numbers, fitting moods). `story_edit` applies many corrections as one step to undo, refuses a line whose `expect` no longer matches, returns the difference and the lines that have to be made again; takes of other lines are kept.

## Together with ElevenLabs' own MCP server

An assistant can have both servers: this one keeps the story, ElevenLabs' makes what is bought. In Claude Code:

```
claude mcp add --transport http ghessesaz http://127.0.0.1:7870/mcp --header "Authorization: Bearer <token>"
claude mcp add --transport http elevenlabs https://api.elevenlabs.io/v1/mcp
```

then `/mcp` once to sign in to ElevenLabs. In a client that is configured by a file (Claude Desktop), with ElevenLabs' local server and an API key:

```json
{
  "mcpServers": {
    "ghessesaz": { "command": "ghessesaz", "args": ["--mcp-stdio"] },
    "elevenlabs": { "command": "uvx", "args": ["elevenlabs-mcp"], "env": { "ELEVENLABS_API_KEY": "<your key>" } }
  }
}
```

(`command` is the one that the robot dialog shows.) The order of work is in the guide topic `with_elevenlabs`: finish the text, make the lines with Pokka, `sound_order` for what is still wanted (the v4 script with tags, voice description, settings, limits, estimated credits), ask the user, order it from ElevenLabs, `add_sound` the link or file.

`add_sound` takes audio by `https` link or absolute path, up to 30 MB, as the clip of a mood, a take of a line, an effect, a background, music or a library item, and keeps the origin as its credit. Links are fetched by the engine: `https` only, never an address of this computer or a private network, also after a redirect, and it must be an audio file and not a web page. It uses no proxy; when the download fails, give the file's path. The program cannot see or confirm what is spent in the other server: the assistant has to ask.

## Limits

- No program can judge the acting. The measurements (match of the recognised text, hiss, pace, pitch, loudness) only point to lines worth hearing.
- One open page does the work. A hidden tab may be put to sleep by the browser; then calls time out until the user looks at it.
- While lines are being made, the story and the performer cannot be changed by an assistant.
- Only the user can: enter API keys, confirm a question, record with the microphone, pick a cover picture. Searching sounds on the internet, the built-in AI writer and editing or deleting library entries are not offered.
- The ElevenLabs and fal paths were tried only without a real key, and `add_sound` was not tried with a real link of ElevenLabs.
- While an assistant or the user writes, the other's change to the same line wins only if it does not give `expect`.

## Design

The engine serves MCP at `/mcp` and hands each call to the studio page, which asks for calls with long polls. The tools are written once, in TypeScript (`web/src/ui/agent`), beside the stores that the buttons use. The build writes their catalogue to `dist/mcp.json`, from which the engine lists them and answers `guide` without a page.

A headless Node process that reuses `application/` was the other way. It was not taken: the stories live in the browser's IndexedDB; decoding, effects, mixing and speech recognition use the browser; there would be a second state that the user neither sees nor can undo; and the installed program would have to carry Node.

The official Python SDK was not put into the engine, because of the packages it brings into the packaged program (cryptography, pywin32 and others); the part of the protocol that a tool server needs is small (`mcp_protocol.py`). Long polling needs no WebSocket package.

When several pages have the switch on, the one where it was turned on last (or where «همین برگه جواب بدهد» was pressed) answers.

## Security

- The engine listens on this computer only and rejects other host names.
- `/mcp` needs the token kept in `~/.ghessesaz/agent.json` (`GHESSESAZ_HOME` moves it), and rejects the Origin of any other site or local server.
- The routes of the page accept only a page of the engine's own address.
- Off until the user turns it on; the page shows what an assistant is doing and has «قطع کن».
- What spends credit (ElevenLabs, fal) or deletes a story is asked in the page, with the price. No tool can answer, and no tool can read a key.
- Files are read only when the assistant names them: audio up to 30 MB or a `.ghessesaz` backup up to 400 MB, by an absolute local path, checked by their first bytes. Files are written only into the export folder that the user chose, under a plain name, and nothing is overwritten.
- The text of the story goes to whatever service the connected assistant uses.
