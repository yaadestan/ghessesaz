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

## Hiss

- Now and then it adds seconds of steady hiss: 4 of 6 takes of one line. A recogniser does not notice, because the words are right. `hisses` looks for a long, steady level.

## Text

- It cannot say «شکمو» (use «پرخور») or «آهای» (use «آی»). New finds go into `domain/text/lexicon.ts`, after a listener approved the replacement.
- Automatic vowel marks made it worse. Mark a word only when it is truly ambiguous.
- Stretched letters («ترسوندییی») sound coy.
- «!» makes a frightened line sound angry. Use «…» (`spokenText` does it).

## Mixing

- One echo shared by all voices was tried and rejected. Matching tone and level is enough.
