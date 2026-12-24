/** Composition root: the only place where the application meets its infrastructure. */
import type { VoiceStudio } from '@/application/ports'
import { ClipPerformer, StudioPerformer, type Performer } from '@/application/performers'
import { decode } from '@/infrastructure/audio/codec'
import { TinyAsrRecognizer } from '@/infrastructure/recognition/tinyAsrRecognizer'
import { BrowserSpeechModel } from '@/infrastructure/speech/browserSpeechModel'
import { EngineSpeechModel } from '@/infrastructure/speech/engineSpeechModel'
import { IndexedDbRepository } from '@/infrastructure/storage/indexedDbRepository'
import { ElevenLabsStudio } from '@/infrastructure/studio/elevenLabsStudio'

export type SpeechPlace = 'engine' | 'browser'

const PERFORMERS: Record<SpeechPlace, () => Performer> = {
  engine: () => new ClipPerformer(new EngineSpeechModel()),
  browser: () => new ClipPerformer(new BrowserSpeechModel()),
}

export const repository = new IndexedDbRepository()

let theRecognizer: TinyAsrRecognizer | undefined
export const recognizer = () => (theRecognizer ??= new TinyAsrRecognizer())

/** A loaded model is large, so there is one of each. */
const performers = new Map<SpeechPlace, Performer>()
export function clipPerformer(place: SpeechPlace): Performer {
  const performer = performers.get(place) ?? PERFORMERS[place]()
  performers.set(place, performer)
  return performer
}

export const engineIsRunning = () => EngineSpeechModel.isRunning()
export const voiceStudio = (key: string): VoiceStudio => new ElevenLabsStudio(key.trim(), decode)
export const studioPerformer = (key: string): Performer => new StudioPerformer(voiceStudio(key))

/** Pokka takes about 1 GB in the page; phones and tablets close a page that wants so much. */
export function fitsInBrowser(): boolean {
  const { deviceMemory } = navigator as { deviceMemory?: number }
  return !matchMedia('(pointer: coarse) and (hover: none)').matches && (deviceMemory ?? 8) >= 4
}
