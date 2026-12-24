# Architecture

```mermaid
flowchart LR
  ui[ui: Vue desk, timeline, library, stores] --> app[application: StoryProduction, StudioCasting]
  app --> domain[domain: text, story, casting, audio, production]
  app --> ports[[ports.ts]]
  infra[infrastructure] -. implements .-> ports
  infra --> wasm[Pokka WASM or WebGPU, in a worker]
  infra --> engine[Python engine, native Pokka]
  infra --> asr[TinyASR WASM, in a worker]
  infra --> eleven[ElevenLabs API]
  infra --> idb[(IndexedDB)]
  infra --> found[Wikimedia Commons, Freesound, donated voices]
```

## Domain (`web/src/domain`)

| Context | Holds |
| --- | --- |
| `text` | Persian normalisation, numbers to words, similarity of two texts, the lexicon of misread words, phonemes, where a word is heard in a sound |
| `story` | entries (speech, pause, cue), the script and prose parser, who speaks and in what mood, the prompt for chat assistants |
| `casting` | reference clips, which clip serves which mood, voice briefs, ready voices |
| `audio` | signals and measurements: pitch, tone colour, hiss, noise floor; changing the pace of a word (`tempo.ts`) |
| `production` | segments, takes and their flaws, choosing takes, complaints, the timeline and mixing, subtitles |
| `library` | assets, their kinds, tags and credits, search in Persian and English |
| `synthesis` | music and simple effects made by code; a `Recipe` with a seed always gives the same sound |

## One story, step by step

1. `parseScript` turns the text into entries. A guessed speaker has `certain: false`.
2. `segmentsOf` joins the consecutive lines of one character and mood, up to 150 letters.
3. `sampleFor` finds the reference clip: the mood's own, or the closest one.
4. `StoryProduction` has a `Performer` (`ClipPerformer` for Pokka, `StudioPerformer` for ElevenLabs) make takes, has TinyASR transcribe each and measures them (`assess`). Unsound ones are tried again.
5. `chooseTakes` picks one take per segment, together, so that a character keeps one pitch.
6. `timeline` levels them and puts them in place, with the user's `Edit`s of gaps and loudness; `mix` renders it, with music if there is any. The studio, the MP3, the audiobook and the ffmpeg export all come from this one timeline.
7. A line may begin before the one before it is over (`Speech.overlap`, `overlap.ts`): it jumps in, or both speak together. Clips then are not one after another: what follows waits for the last sound, the voices that meet are turned down as needed, and the ffmpeg export puts them on tracks of their own.

A complaint about a take (`revision.ts`) picks another take without that fault, or has new ones made. A misread word gets another spelling for the voice only: in one place (`Speech.said`, a word and its how-many-th time in the line) or everywhere (the user's dictionary, kept outside the stories). A word can also be drawn out: `Edit.paces` belongs to one take, and `soundOfTake` applies it, so nothing is generated again.

A segment's id contains its speaker, mood and text, and a take remembers its clip. Editing a line therefore invalidates only that line's takes.

## The copy on disk

The browser stays the place where the program works. When the engine is there (API 4), `DiskKeeper` (`application/keepOnDisk.ts`) copies what is saved in the browser to a folder: `Documents/قصه‌ساز`, or `GHESSESAZ_STORIES`. The engine (`keep.py`) stores documents and sounds; it knows no stories.

- A sound is a file named by its SHA-256, so it is written once, and only new ones are sent.
- A document names the revision it changes. If that is not the one there, or it is older, nothing is overwritten: the story goes on as a second one, and both stay.
- Removing in the browser only hides the copy («پاک‌شده‌ها»); deleting it for good is a button of its own. Up to five earlier versions, at least ten minutes apart, are in `versions/`.
- Each story carries the user's spellings. API keys are not part of anything that is written.

## Two ways to run Pokka

`ClipPerformer` works with either: `BrowserSpeechModel` and `EngineSpeechModel` implement the same `SpeechModel` port. The engine is stateless: clip in, latents out; latents and text in, sound out. Model files come from the engine when it is running, else from Hugging Face into the browser's cache.
