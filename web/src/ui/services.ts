/** Composition root: the only place where the application meets its infrastructure. */
import { StudioCasting } from '@/application/castVoices'
import { dictionaryOf, type Dictionaries } from '@/application/dictionary'
import { respell } from '@/domain/text/lexicon'
import { ClipPerformer, StudioPerformer, type Performer } from '@/application/performers'
import { DiskKeeper } from '@/application/keepOnDisk'
import { StoryProduction } from '@/application/produceStory'
import type { Assistant, AssetStore, SoundGenerator, SoundSource, SpeechModel, VoiceStudio } from '@/application/ports'
import type { Samples } from '@/domain/audio/signal'
import type { StockVoice } from '@/domain/casting/stockVoices'
import { recipeAt } from '@/domain/synthesis/recipe'
import { decode } from '@/infrastructure/audio/codec'
import { assess, synthesize } from '@/infrastructure/audio/render'
import { engineIsRunning } from '@/infrastructure/engine/engineApi'
import { EngineShelf } from '@/infrastructure/engine/engineShelf'
import { EngineSounds } from '@/infrastructure/engine/engineSounds'
import { EngineSpeechModel } from '@/infrastructure/engine/engineSpeechModel'
import { ChatAssistant } from '@/infrastructure/assistant/chatAssistant'
import { DonatedVoices } from '@/infrastructure/sounds/donatedVoices'
import { Freesound } from '@/infrastructure/sounds/freesound'
import { WikimediaCommons } from '@/infrastructure/sounds/wikimediaCommons'
import { IndexedDbAssets } from '@/infrastructure/storage/indexedDbAssets'
import { TinyAsrRecognizer } from '@/infrastructure/recognition/tinyAsrRecognizer'
import { BrowserSpeechModel } from '@/infrastructure/speech/browserSpeechModel'
import { IndexedDbRepository } from '@/infrastructure/storage/indexedDbRepository'
import { browserLinks } from '@/infrastructure/storage/browserLinks'
import { ElevenLabsSounds } from '@/infrastructure/studio/elevenLabsSounds'
import { ElevenLabsStudio } from '@/infrastructure/studio/elevenLabsStudio'
import { FalSounds } from '@/infrastructure/studio/falSounds'

export type SpeechPlace = 'engine' | 'browser'

const SPEECH: Record<SpeechPlace, () => SpeechModel> = {
  engine: () => new EngineSpeechModel(),
  browser: () => new BrowserSpeechModel(),
}

const stories = new IndexedDbRepository(undefined, () => alert('قصه‌ساز در یک برگهٔ دیگر هم باز است. آن را ببند تا قصه‌هایت این‌جا باز شوند.'))
const assets = new IndexedDbAssets()

/** Copies to the folder of the engine whatever is saved through the two below. */
export const keeper = new DiskKeeper(new EngineShelf(), browserLinks, stories, assets)
export const engineHasFolder = () => EngineShelf.isThere().catch(() => false)
export const repository = keeper.watchStories(stories)
export const assetStore: AssetStore = keeper.watchAssets(assets)
export const wikimedia: SoundSource = new WikimediaCommons()
export const donatedVoices: SoundSource = new DonatedVoices()
export const freesound = (key: string): SoundSource => new Freesound(key.trim())

let theRecognizer: TinyAsrRecognizer | undefined
export const recognizer = () => (theRecognizer ??= new TinyAsrRecognizer())

export const productionWith = (performer: Performer) => new StoryProduction(performer, recognizer(), assess)

/** A loaded model is large, so there is one of each. */
const models = new Map<SpeechPlace, SpeechModel>()
export function speechModel(place: SpeechPlace): SpeechModel {
  const model = models.get(place) ?? SPEECH[place]()
  models.set(place, model)
  return model
}
export const clipPerformer = (place: SpeechPlace, own: () => Dictionaries): Performer => new ClipPerformer(speechModel(place), () => dictionaryOf('pokka', own()))

export const assistantAt = (address: string, key: string, model: string): Assistant => new ChatAssistant(address, key.trim(), model)
export { engineIsRunning }
export const engineSounds = new EngineSounds()
export const soundGenerator = (service: 'fal' | 'elevenlabs', key: string): SoundGenerator => new { fal: FalSounds, elevenlabs: ElevenLabsSounds }[service](key.trim(), decode)
export const voiceStudio = (key: string): VoiceStudio => new ElevenLabsStudio(key.trim())
/** Makes clips with the studio, with the words spelled as it says them right. */
export const studioCasting = (key: string, own: Dictionaries) => new StudioCasting(voiceStudio(key), recognizer(), (script) => respell(script, dictionaryOf('elevenlabs', own)))
export const studioPerformer = (key: string, own: () => Dictionaries): Performer => new StudioPerformer(voiceStudio(key), () => dictionaryOf('elevenlabs', own()))

export { assess as measured, synthesize }
/** A sound from an address: a file of the program, one on the internet, or a recipe that is followed. */
export async function soundAt(address: string): Promise<Samples> {
  const recipe = recipeAt(address)
  if (recipe) return synthesize(recipe)
  const file = await fetch(new URL(address, document.baseURI))
  if (!file.ok) throw new Error(`HTTP ${file.status}: ${address}`)
  return decode(await file.arrayBuffer())
}
export const stockClip = (voice: StockVoice) => soundAt(`voices/${voice}.mp3`)

/** Pokka takes about 1 GB in the page; phones and tablets close a page that wants so much. */
export function fitsInBrowser(): boolean {
  const { deviceMemory } = navigator as { deviceMemory?: number }
  return !matchMedia('(pointer: coarse) and (hover: none)').matches && (deviceMemory ?? 8) >= 4
}
