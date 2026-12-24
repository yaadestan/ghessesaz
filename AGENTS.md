# Working on Ghessesaz

A Persian story goes in, a multi-voice audio play comes out. Users are Persian speakers, not engineers. Page text is Persian, code and comments are English.

## Commands

| Where | What |
| --- | --- |
| `web/` | `npm run dev`, `npx vitest run`, `npx vue-tsc --noEmit`, `npx vite build` |
| `engine/` | `uv sync`, `uv run pytest -q`, `uv run ruff check .`, `uv run ruff format .` |
| `browser-engine/` | `./build.sh` (Rust, about 7 minutes; its output in `web/public/pokka` is committed) |

`npm run dev` forwards `/api` and `/models` to the engine on port 7870.

## Rules

- Story logic lives once, in `web/src/domain`. It imports nothing from Vue, the browser or the network. The engine knows no stories.
- Dependencies point inwards: `ui` → `application` → `domain`; `infrastructure` implements `application/ports.ts`; only `ui/services.ts` joins them.
- **Read `docs/knowledge/` before changing how speech is made.** Those rules came from a native listener, and several contradict intuition.
- No program can judge the acting. A change to clips, punctuation, takes or mixing needs a person's ear; say so instead of claiming that it sounds better.
- Never commit API keys, models, recordings of real people or output of ElevenLabs. The ready voices in `web/public/voices` are synthetic.
- Every ElevenLabs call costs the user money. It starts from a button that states the price.
- Tests never write into the user's folders: point `GHESSESAZ_STORIES` at a temporary one when running the engine.
- The page must work under any path (GitHub Pages) and without the engine. Test with `vite build`, not only with the dev server.
- Interface: use the colours in `web/src/ui/style.css`, keep touch targets at 44 px, respect `prefers-reduced-motion`, check 360 px width.
