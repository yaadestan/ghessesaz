# Reference clips

- 3 to 5 seconds of continuous speech, close to the microphone, dry room, no music.
- The clip is the acting. Its mood is what the story will sound like.
- **Fear:** clips made with `[trembling voice]` or breathy tags sounded seductive, and with `[shouting]` angry. The best result was the calm clip of the character with hesitant punctuation.
- **Anger:** a really angry clip works well. Keep it for angry lines only.
- Listen to a generated clip before using it. ElevenLabs misread «آهای» as well.
- All clips of a character must come from the same voice, distance and room.
- Get permission before copying a real person's voice.

- Man or woman (`domain/casting/gender.ts`): the user's choice, then the script's `@` description, words such as «آقا» and «خاله», a list of first names, and how others call the character («مش صفر»). Animals, children and unknown names stay open. A calm clip below 150 Hz sounds like a man, above 162 Hz like a woman.
- Pokka's own voices of other languages speak Persian that the recogniser reads without mistakes. The ready voices `narrator`, `man`, `elder` and `girl` were made from its CC0 ones, `woman` (`it`), `grandmother` (`hi`) and `wolf` (`pl`) from CC BY 4.0 ones. The narrator was chosen by ear among four.
- Pokka copies the noise of a clip into every line. The first ready voices had a floor of -35 to -43 dB under the speech and were heard as noisy; those of today have -46 dB or less. `isNoisyReadyVoice` finds the old ones in kept stories, which get the clean ones when they are opened.

`domain/casting/voiceBrief.ts` holds the scripts and descriptions that follow these rules.
