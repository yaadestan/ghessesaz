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

- What works is to correct the finished line (`intonation.ts`, used by `polish.ts`): every line comes 75 % of the way to the pitch of its clip, by 3.5 semitones at most. The swings of the vocal cords are moved and keep their form (PSOLA), so the voice stays who it is: 0.88 to 0.94 like itself in speaker prints, against 0.45 to 0.70 when the line is simply played faster or slower. Measured on 103 lines of one play, the mean leap from line to line went from 3.1 to 1.6 semitones (narrator), 2.4 to 1.2 and 2.5 to 1.6. Of the 12 lines that changed most, a recogniser read 11 letter for letter as before and one with a single letter less. Not yet judged by a listener.

## What can be controlled

| Wanted | In the model | What the program does |
| --- | --- | --- |
| Voice, room, tone | the first 5 s of the clip | settles every clip once (`settleVoices.ts`) |
| Mood | only through the clip; no tags | a clip for each mood |
| Pitch | nothing | `intonation.ts` afterwards |
| Pace, drawn-out vowels | nothing | `tempo.ts` afterwards |
| Rests | a comma or full stop, loosely; 0.11 s between sentences it says one by one | `domain/prosody` afterwards |
| Which words are drawn out | nothing | `domain/prosody` finds them in the text, `tempo.ts` stretches them |
| Pronunciation | the spelling, or phoneme tokens | the dictionary, IPA between slashes |
| Another reading | `seed`; `temp` hardly matters | several takes, the best is chosen |

The runtime also takes `eos_threshold`, `steps_after_eos` and `min_steps_before_eos`: they say when it stops, not how it speaks. Its guidance is fixed at 1. A script of the authors, `optimize_voice.py`, makes one voice from several clips by training on a GPU; not tried.

## One person

Measured with speaker prints (WeSpeaker ResNet34; 1 is the same sound, two characters are 0 to 0.3). A listener who heard "another person" and the numbers agreed: takes of 0.42 to 0.51 to their clip passed, those of 0.13 to 0.32 did not.

- Pokka copies a clip loosely: the lines of one narrator were 0.29 like the clip on average, the worst 0.16.
- It copies its own speech much better. With its best reading of the clip as the reference, the lines were 0.73 like that reference and 0.47 like the clip (worst 0.37).
- So the program settles every clip once before its first line (`settleVoices.ts`): it reads a few lines from the clip and keeps the reading that is most like the character. A mood is settled to the calm voice too, because a clip of a mood was sometimes made with another voice.
- It does not follow a clip that was made higher for a child: its lines went back to a grown-up (0.05 to 0.15 like the clip). Make the finished lines higher instead: the effect «کودک».
- A lower temperature, a longer or a louder clip did not help.
- A sentence of the same voice before each line made lines more alike still (0.75), but it has to be cut off again. Not done yet.

## Pace

- There is no setting for the speed (its manual says so too). The manual says that it copies the pace of the clip, but a clip slowed down to 0.85 or 0.7 gave lines of the same length.
- What helps: finished lines are slowed down a little, never below 0.88 of their speed, when they are faster than natural by their letters (`easySpeed`). Counting words a minute was wrong: lines of short words, which were calm already, were drawn out to 0.7 and sounded slow and artificial, takes of earlier versions, whose words have no times, rest at least where Pokka said sentences one by one (`breaths`), and among the takes the calmer one is preferred.
- The temperature (0.05 to 0.4) changed neither the pace nor how far the pitch wanders from seed to seed (about 1.8 semitones).
- It often starts in the middle of the first letter, without any silence before it: 38 of 135 lines. A silence after the clip or more steps at the end changed nothing. Takes that begin cleanly are preferred (`abruptness`).

## Rests and drawn-out words

Measured on 174 lines of one play (1530 borders between words, times from TinyASR):

- Pokka hardly rests at the marks of a text. The middle silence was 0.10 s at «،», 0.16 at «.», 0.12 at «!», 0.10 at «؟» and 0.13 at «…»; under 0.12 s at 57 % of the commas and 35 % of the full stops. Somebody who reads to children rests 0.3 to 1.05 s between phrases ([Yang 2007](https://www.isca-archive.org/interspeech_2007/yang07e_interspeech.pdf)).
- `scoreOf` says from the text alone where to rest, how long, and what to draw out; `phrasingOf` places that on a take by the words that were heard. Both know nothing of the page.
- A silence may only be made longer where the voice stops by itself. Putting one in at the quietest place near a border cut a word in two in about 16 of 174 lines («کوچولوی» became «کوچک چلوی»), because the recogniser tells a word up to half a second late. With silences of 0.09 s and more only, the recogniser read the lines as well as before (0.982 against 0.984), and 141 rests got longer, 48 shorter. 17 of 202 ends of sentences had no silence at all: such takes are chosen less (`missed`).
- With longer rests the words themselves need less slowing down.
- The lengths of the rests are starting values from the literature and have not been judged by a listener yet.
- «خیییلی» is sent as «خیلی» and stretched afterwards: the model never sees the repeated letters.

## Questions

- A question without a question word is said as a plain sentence in about half of the takes. More marks («؟؟», «؟!») or «آیا» did not help. TinyASR hears the difference and writes «.» in place of «؟» (`questions.ts`), so takes are made until one asks.

## Hiss

- Now and then it adds seconds of steady hiss: 4 of 6 takes of one line. A recogniser does not notice, because the words are right. `hisses` looks for a long, steady level.

## Text

- It cannot say «شکمو» (use «پرخور») or «آهای» (use «آی»). New finds go into `domain/text/lexicon.ts`, after a listener approved the replacement.
- Automatic vowel marks made it worse. Mark a word only when it is truly ambiguous.
- A word alone often goes on babbling. Try a pronunciation inside its sentence, then cut the word out at the quietest points.
- Of the vowel marks only «َ» is read as such; «ِ» comes out long as «ای» and «ُ» as «او». IPA between slashes works for a whole word. The spaces around it must reach the model as tokens of their own: without them it stuck to the word before («گفت هوا» became «گفتن هوا») and the word after it fell apart into letters.
- Stretched letters («ترسوندییی») sound coy.
- «!» makes a frightened line sound angry. Use «…» (`spokenText` does it).

## Mixing

- One echo shared by all voices was tried and rejected. Matching tone and level is enough.
- Every take gets what a studio does (`polish.ts`): no rumble, the tone of the character's calm clip within a few dB, and a 2:1 compression. It is measured, not yet judged by a listener; «پرداخت استودیویی» in the export dialog turns it off.
