import { hisses, measureVoice, noiseFloor, type VoiceTraits } from '../audio/acoustics'
import { abruptness, seconds, type Samples } from '../audio/signal'
import { SAME_VOICE } from '../casting/likeness'
import { letters, similarity } from '../text/persian'
import type { HeardWord } from '../text/passage'
import { unasked } from '../text/questions'

/** In place of a voice, for a line that the user said and recorded. */
export const OWN_VOICE = 'own'

/** One generation of a segment and what was found out about it. */
export interface Take {
  seed: number
  /** The reference clip or the studio voice it was made with. */
  voiceId: string
  audio: Samples
  heard: string
  accuracy: number
  hiss: boolean
  /** Questions of the text that sound like plain sentences. */
  unasked?: number
  /** When each word was heard; earlier versions did not keep it. The rests and the drawn-out words are placed by it. */
  words?: readonly HeardWord[]
  /** Ends of sentences that the voice ran through. */
  missed?: number
  /** Its length against what the text needs: 1 is natural. */
  pace: number
  traits: VoiceTraits
  /** How much it is like the voice it was made from, when the program could tell. */
  likeness?: number
  /** A paid studio acted it for a story that the free model speaks; `voiceId` is then the clip it stands in for. */
  by?: 'elevenlabs'
}

const LETTERS_A_SECOND = 11
const REST = 0.4 // seconds at a mark inside of a line; whoever counts («یک، دو، سه») rests longer than they speak
const rests = (text: string) => text.match(/[،؛,;.!؟?…]+(?=\s*\p{L})/gu)?.length ?? 0
export const ACCURATE = 0.9

/** How long a text takes when it is said naturally, neither slowly nor fast. By its letters: many short words are not more to say. */
export const naturalSeconds = (text: string) => Math.max(0.6, letters(text).length / LETTERS_A_SECOND + rests(text) * REST)

export function assess(text: string, audio: Samples, heard: string, seed: number, voiceId: string): Take {
  return {
    seed,
    voiceId,
    audio,
    heard,
    accuracy: similarity(text, heard),
    unasked: unasked(text, heard),
    hiss: hisses(audio),
    pace: seconds(audio) / naturalSeconds(text),
    traits: measureVoice(audio),
  }
}

/** Fit to be used without asking the user. */
export const isSound = (take: Take) => !take.hiss && take.accuracy >= ACCURATE && take.pace > 0.55 && take.pace < 2.2

const CALM = 1.15 // the pace that suits a story; from about 1.4 on it drags
const RUN_THROUGH = 2 // points for a sentence that ends without a rest
const CUT_INTO = 5 // points for a first letter that is not whole

const NOISE = { from: -40, most: 12, each: 0.25, least: 2.5 } // dB, dB, points for each dB, seconds: a short line has no silence in which noise could be told from speech
const noises = new WeakMap<Samples, number>()
/** Noise that is heard under the voice, in points. */
function noiseOf(sound: Samples): number {
  const known = noises.get(sound) ?? (seconds(sound) < NOISE.least ? 0 : Math.min(NOISE.most, Math.max(0, noiseFloor(sound) - NOISE.from)) * NOISE.each)
  noises.set(sound, known)
  return known
}

/** How unfit a take is by itself, in the unit of the pitch: one semitone is one point. */
export function flaws(take: Take): number {
  const { pitch, pitchDrift, toneDrift } = take.traits
  return (
    (isSound(take) ? 0 : 50) +
    (take.hiss ? 50 : 0) +
    (1 - take.accuracy) * 60 +
    (take.unasked ?? 0) * 6 +
    (take.missed ?? 0) * RUN_THROUGH +
    Math.abs(Math.log2(take.pace / CALM)) * 1.5 +
    pitchDrift * 0.5 +
    toneDrift * 0.4 +
    abruptness(take.audio) * CUT_INTO +
    noiseOf(take.audio) +
    Math.max(0, SAME_VOICE + 0.2 - (take.likeness ?? 1)) * 25 +
    (pitch === undefined ? 2 : 0)
  )
}
