# Architecture

```mermaid
flowchart LR
  ui[ui: Vue steps, stores] --> app[application: StoryProduction, StudioCasting]
  app --> domain[domain: text, story, casting, audio, production]
  app --> ports[[ports.ts]]
  infra[infrastructure] -. implements .-> ports
  infra --> wasm[Pokka WASM or WebGPU, in a worker]
  infra --> engine[Python engine, native Pokka]
  infra --> asr[TinyASR WASM, in a worker]
  infra --> eleven[ElevenLabs API]
  infra --> idb[(IndexedDB)]
```

## Domain (`web/src/domain`)

| Context | Holds |
| --- | --- |
| `text` | Persian normalisation, numbers to words, similarity of two texts, the lexicon of misread words |
| `story` | entries (speech, pause, cue), the script and prose parser, who speaks and in what mood, the prompt for chat assistants |
| `casting` | reference clips, which clip serves which mood, voice briefs, ready voices |
| `audio` | signals and measurements: pitch, tone colour, hiss, noise floor |
| `production` | segments, takes and their flaws, choosing takes, complaints, the timeline and mixing |

## One story, step by step

1. `parseScript` turns the text into entries. A guessed speaker has `certain: false`.
2. `segmentsOf` joins the consecutive lines of one character and mood, up to 150 letters.
3. `sampleFor` finds the reference clip: the mood's own, or the closest one.
4. `StoryProduction` has a `Performer` (`ClipPerformer` for Pokka, `StudioPerformer` for ElevenLabs) make takes, has TinyASR transcribe each and measures them (`assess`). Unsound ones are tried again.
5. `chooseTakes` picks one take per segment, together, so that a character keeps one pitch.
6. `timeline` levels them and puts them in place, with the user's `Edit`s of gaps and loudness; `mix` renders it, with music if there is any. The studio, the MP3 and the ffmpeg export all come from this one timeline.

A complaint about a take (`revision.ts`) picks another take without that fault, or has new ones made. A misread word gets another spelling for the voice only (`pronunciations`).

A segment's id contains its speaker, mood and text, and a take remembers its clip. Editing a line therefore invalidates only that line's takes.

## Two ways to run Pokka

`ClipPerformer` works with either: `BrowserSpeechModel` and `EngineSpeechModel` implement the same `SpeechModel` port. The engine is stateless: clip in, latents out; latents and text in, sound out. Model files come from the engine when it is running, else from Hugging Face into the browser's cache.
