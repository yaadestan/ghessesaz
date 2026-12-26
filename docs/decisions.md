# Decisions

| Decision | Why |
| --- | --- |
| Roles and moods by rules, corrected by the user | Instant, free, offline and explainable; a mistake costs one click. For messy prose, a prompt lets the user's own chat assistant do it. |
| The prompt is generated from the domain (moods, lexicon) | The prompt and the parser cannot disagree; a test parses the prompt's own example. |
| All logic in TypeScript, a thin Python engine | One implementation serves both the web page and the installed program. |
| An own WebAssembly build of Pokka | The official web bundle has no voice encoder, so it cannot use a story's own voices. |
| TinyASR rather than Whisper for checking | On 63 of our takes its mean match was 97.8 % against 94.3 %, in 0.16 s on a CPU against about 10 s on a GPU. |
| TinyASR is not in the repository; the program downloads it, and only the offline installer carries it, as a GPL-3.0 whole with its notices and source | It is GPL-3.0, this repository is Apache-2.0. |
| A second Windows installer carries the models | It starts producing without a download, also where Hugging Face cannot be reached. Their licences allow it ([NOTICE.md](../engine/installer/licences/NOTICE.md)). |
| Model files come from fixed revisions and are checked by size and SHA-256 | A cut off file, a login page or a changed upstream file must not end up as the model. |
| One calm clip per character, extra clips only for some moods | Fear and softness came out better from a calm clip than from an acted one. |
| Several takes, chosen together | The same clip and text give a different pitch with each seed; the listener hears it as two people. |
| A `Performer` speaks the story: Pokka with clips, or ElevenLabs with its own voices | Listening, choosing and mixing are shared. Takes of both are kept, so the user can compare and go back. |
| Complaints are buttons, not free text, for Pokka | It takes no instructions. Each button maps to a measured property (length, pitch) or to a new spelling or mood. Only ElevenLabs gets the user's own words. |
| ElevenLabs is optional and called from the page | No server holds the key. |
| A copy of stories and library in `Documents`, not in an app-data folder | People find it, back it up and move it; clearing a browser or using another window loses nothing. |
| A conflict makes a second story instead of merging | Takes cost money; a wrong merge could lose them, a second story never does. |
| A new pronunciation holds for one place unless the user says otherwise | «تور» and «تورِ» stand in one sentence. |
| Drawing out a word changes the sound, not the text | Pokka has no such control, and stretched letters sound coy. |
| Simple music and effects are made by code | They work offline on every device and are free of licences. Generated music of a model sounds better, but costs money or a large download. |
| The Windows program is an icon beside the clock and a browser window in app mode (the default browser, else Edge), not a web view | Stories are in the browser's IndexedDB. A web view (pywebview, Electron) has storage of its own, so everyone who made stories in the browser would see an empty library. Downloads, the microphone and file inputs also work as they already do. |
| The port never changes by itself | The browser keeps the stories under the address, port included. A taken port is told to the user. |
| The icon beside the clock is made with ctypes | A menu of three items needs no library (pystray would add Pillow). |
| Voices are told apart by a speaker model in the engine (WeSpeaker, 26 MB) | Pitch and tone colour let through takes that a listener called another person; the speaker prints agreed with the listener. In the page alone, pitch is still used. |
| The loudspeaker is woken before a sound | Wireless ones sleep when it is quiet and swallow the first half second. |
| An overlap is kept on the line, not in the `Edit` of its segment | An edit is keyed by the segment's text, so new words would lose it. It is said as «jumps in by so many seconds» or «together», so it stays right when a line is made again. |
| Seconds of an overlap count from where the earlier voice falls silent | Takes end with a little silence; counted from the end of the file, a short overlap would not be heard. |
| Where voices meet, the sounds themselves are shaped in the timeline | The interrupted voice gives way by 6 dB, and a limiter keeps the sum under -2 dB, so the player, every file and the exported tracks are the same without clipping. |
| M4B chapters are written by the program into what `mediabunny` makes | It writes no chapters. Players read either a chapter text track or Nero's `chpl` list, so both are written. |
| AI assistants act through the open studio page; the engine only passes their calls on ([mcp.md](mcp.md)) | The stories live in the browser, and the user sees and can undo what is done. |
| A settled voice is remembered by its sound, for all stories, in a database of its own | Looking for it is the slow start of a story, and the same clip gives the same answer. It can be found again, so it is not in backups and only the newest 200 stay. |
