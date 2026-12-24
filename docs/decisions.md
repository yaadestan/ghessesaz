# Decisions

| Decision | Why |
| --- | --- |
| Roles and moods by rules, corrected by the user | Instant, free, offline and explainable; a mistake costs one click. For messy prose, a prompt lets the user's own chat assistant do it. |
| The prompt is generated from the domain (moods, lexicon) | The prompt and the parser cannot disagree; a test parses the prompt's own example. |
| All logic in TypeScript, a thin Python engine | One implementation serves both the web page and the installed program. |
| An own WebAssembly build of Pokka | The official web bundle has no voice encoder, so it cannot use a story's own voices. |
| TinyASR rather than Whisper for checking | On 63 of our takes its mean match was 97.8 % against 94.3 %, in 0.16 s on a CPU against about 10 s on a GPU. |
| TinyASR is downloaded at run time | It is GPL-3.0, this repository is Apache-2.0. |
| One calm clip per character, extra clips only for some moods | Fear and softness came out better from a calm clip than from an acted one. |
| Several takes, chosen together | The same clip and text give a different pitch with each seed; the listener hears it as two people. |
| A `Performer` speaks the story: Pokka with clips, or ElevenLabs with its own voices | Listening, choosing and mixing are shared. Takes of both are kept, so the user can compare and go back. |
| Complaints are buttons, not free text, for Pokka | It takes no instructions. Each button maps to a measured property (length, pitch) or to a new spelling or mood. Only ElevenLabs gets the user's own words. |
| ElevenLabs is optional and called from the page | No server holds the key. |
