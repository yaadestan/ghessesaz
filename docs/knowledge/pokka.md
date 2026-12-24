# What we know about Pokka in Persian

Model 1.0, q8 weights, 24 kHz. Findings come from listening tests of one play with a native listener, not from a large study.

## How it behaves

- It has no emotion control. It copies the voice, tone, room, noise, echo **and mistakes** of the reference clip.
- It uses only the first 5 seconds of the clip.
- It has no rules for Persian numbers: write them as words (`spokenNumbers`).
- Temperature 0.25 and a pause of 0.11 s between sentences are the settled values.

## Pitch

- With one clip and one text, the median pitch ranged from about 182 to 304 Hz between seeds. Listeners call this «چند پرده».
- So make several takes, prefer little drift within a take, and choose takes of a character with a common pitch.
- Room and tone jump where two generations meet. Generate consecutive lines of a character in one piece.

## One person

Measured with speaker prints (WeSpeaker ResNet34; 1 is the same sound, two characters are 0 to 0.3). A listener who heard "another person" and the numbers agreed: takes of 0.42 to 0.51 to their clip passed, those of 0.13 to 0.32 did not.

- Pokka copies a clip loosely: the lines of one narrator were 0.29 like the clip on average, the worst 0.16.
- It copies its own speech much better. With its best reading of the clip as the reference, the lines were 0.73 like that reference and 0.47 like the clip (worst 0.37).
- So the program settles every clip once before its first line (`settleVoices.ts`): it reads a few lines from the clip and keeps the reading that is most like the character. A mood is settled to the calm voice too, because a clip of a mood was sometimes made with another voice.
- It does not follow a clip that was made higher for a child: its lines went back to a grown-up (0.05 to 0.15 like the clip). Make the finished lines higher instead: the effect «کودک».
- A lower temperature, a longer or a louder clip did not help.
- A sentence of the same voice before each line made lines more alike still (0.75), but it has to be cut off again. Not done yet.

## Questions

- A question without a question word is said as a plain sentence in about half of the takes. More marks («؟؟», «؟!») or «آیا» did not help. TinyASR hears the difference and writes «.» in place of «؟» (`questions.ts`), so takes are made until one asks.

## Hiss

- Now and then it adds seconds of steady hiss: 4 of 6 takes of one line. A recogniser does not notice, because the words are right. `hisses` looks for a long, steady level.

## Text

- It cannot say «شکمو» (use «پرخور») or «آهای» (use «آی»). New finds go into `domain/text/lexicon.ts`, after a listener approved the replacement.
- Automatic vowel marks made it worse. Mark a word only when it is truly ambiguous.
- A word alone often goes on babbling. Try a pronunciation inside its sentence, then cut the word out at the quietest points.
- Of the vowel marks only «َ» is read as such; «ِ» comes out long as «ای» and «ُ» as «او». IPA between slashes works for a whole word.
- Stretched letters («ترسوندییی») sound coy.
- «!» makes a frightened line sound angry. Use «…» (`spokenText` does it).

## Mixing

- One echo shared by all voices was tried and rejected. Matching tone and level is enough.
- Every take gets what a studio does (`polish.ts`): no rumble, the tone of the character's calm clip within a few dB, and a 2:1 compression. It is measured, not yet judged by a listener; «پرداخت استودیویی» in the export dialog turns it off.
