/** Composition root: the only place where the application meets its infrastructure. */
import { StudioCasting } from '@/application/castVoices'
import { heardText } from '@/application/dictionary'
import { spokenText } from '@/domain/production/segment'
import { OWN_VOICE, type Take } from '@/domain/production/take'
import { dictionaryOf, type Dictionaries } from '@/application/dictionary'
import { respell } from '@/domain/text/lexicon'
import { ClipPerformer, StudioPerformer, type Performer } from '@/application/performers'
import { actedTake, actedTogether, studioTake } from '@/application/improveLines'
import type { Project } from '@/application/project'
import type { Segment } from '@/domain/production/segment'
import { plainText } from '@/domain/story/delivery'
import { DiskKeeper } from '@/application/keepOnDisk'
import { VoiceEar, VoiceSettler } from '@/application/settleVoices'
import { StoryProduction } from '@/application/produceStory'
import type { Assistant, AssetStore, OnProgress, SoundCleaner, SoundGenerator, SoundSource, SpeechModel, VoiceShelf, VoiceStudio, VoiceFolder } from '@/application/ports'
import type { Samples } from '@/domain/audio/signal'
import type { StockVoice } from '@/domain/casting/stockVoices'
import { recipeAt } from '@/domain/synthesis/recipe'
import { decode } from '@/infrastructure/audio/codec'
import { assess, synthesize } from '@/infrastructure/audio/render'
import { engineIsRunning, modelReady, statusOf } from '@/infrastructure/engine/engineApi'
import { EngineShelf } from '@/infrastructure/engine/engineShelf'
import { EngineVoices } from '@/infrastructure/engine/engineVoices'
import { EngineSounds } from '@/infrastructure/engine/engineSounds'
import { EngineVoicePrinter } from '@/infrastructure/engine/engineVoicePrinter'
import { EngineSpeechModel } from '@/infrastructure/engine/engineSpeechModel'
import { ChatAssistant } from '@/infrastructure/assistant/chatAssistant'
import { DonatedVoices } from '@/infrastructure/sounds/donatedVoices'
import { Freesound } from '@/infrastructure/sounds/freesound'
import { WikimediaCommons } from '@/infrastructure/sounds/wikimediaCommons'
import { IndexedDbAssets } from '@/infrastructure/storage/indexedDbAssets'
import { ElevenLabsRecognizer } from '@/infrastructure/studio/elevenLabsRecognizer'
import { TinyAsrRecognizer } from '@/infrastructure/recognition/tinyAsrRecognizer'
import { BrowserSpeechModel } from '@/infrastructure/speech/browserSpeechModel'
import { IndexedDbVoiceMemory } from '@/infrastructure/storage/indexedDbVoiceMemory'
import { IndexedDbRepository } from '@/infrastructure/storage/indexedDbRepository'
import { browserLinks } from '@/infrastructure/storage/browserLinks'
import { ElevenLabsSounds } from '@/infrastructure/studio/elevenLabsSounds'
import { ElevenLabsStudio } from '@/infrastructure/studio/elevenLabsStudio'
import { ElevenLabsVoices } from '@/infrastructure/studio/elevenLabsVoices'
import { FalSounds } from '@/infrastructure/studio/falSounds'

export type SpeechPlace = 'engine' | 'browser'

const SPEECH: Record<SpeechPlace, () => SpeechModel> = {
  engine: () => new EngineSpeechModel(),
  browser: () => new BrowserSpeechModel(),
}

const stories = new IndexedDbRepository(undefined, () => alert('قصه‌ساز در یک برگهٔ دیگر هم باز است. آن را ببند تا قصه‌هایت این‌جا باز شوند.'))
const assets = new IndexedDbAssets()
const voiceMemory = new IndexedDbVoiceMemory()

/** Copies to the folder of the engine whatever is saved through the two below. */
export const keeper = new DiskKeeper(new EngineShelf(), browserLinks, stories, assets)
export const engineHasFolder = () => EngineShelf.isThere().catch(() => false)
export const repository = keeper.watchStories(stories)
export const assetStore: AssetStore = keeper.watchAssets(assets)
export const voiceFolder: VoiceFolder = new EngineVoices()
export const wikimedia: SoundSource = new WikimediaCommons()
export const donatedVoices: SoundSource = new DonatedVoices()
export const freesound = (key: string): SoundSource => new Freesound(key.trim())

let theRecognizer: TinyAsrRecognizer | undefined
export const recognizer = () => (theRecognizer ??= new TinyAsrRecognizer())

let theEar: VoiceEar | undefined
/** Tells voices apart, where the engine of the computer can. */
export async function voiceEar(): Promise<VoiceEar | undefined> {
  if (!theEar && (await EngineVoicePrinter.isThere().catch(() => false))) theEar = new VoiceEar(new EngineVoicePrinter())
  return theEar
}

export const productionWith = (performer: Performer, ear?: VoiceEar) => new StoryProduction(performer, recognizer(), assess, ear)

/** A loaded model is large, so there is one of each. */
const models = new Map<SpeechPlace, SpeechModel>()
export function speechModel(place: SpeechPlace): SpeechModel {
  const model = models.get(place) ?? SPEECH[place]()
  models.set(place, model)
  return model
}
export const voiceSettler = (place: SpeechPlace, ear: VoiceEar) => new VoiceSettler(speechModel(place), recognizer(), ear, voiceMemory)
export const clipPerformer = (place: SpeechPlace, own: () => Dictionaries): Performer => new ClipPerformer(speechModel(place), () => dictionaryOf('pokka', own()))

export const assistantAt = (address: string, key: string, model: string): Assistant => new ChatAssistant(address, key.trim(), model)
export { engineIsRunning }
export const engineModelThere = async () => (await statusOf('status')).state === 'ready'
export const engineModelReady = (onProgress: OnProgress) => modelReady('status', 'model', onProgress)
export const engineSounds = new EngineSounds()
export const soundGenerator = (service: 'fal' | 'elevenlabs', key: string): SoundGenerator => new { fal: FalSounds, elevenlabs: ElevenLabsSounds }[service](key.trim(), decode)
export const soundCleaner = (key: string): SoundCleaner => new ElevenLabsSounds(key.trim(), decode)
export const voiceShelf = (key: string): VoiceShelf => new ElevenLabsVoices(key.trim())
export const voiceStudio = (key: string): VoiceStudio => new ElevenLabsStudio(key.trim())
/** Makes clips with the studio, with the words spelled as it says them right. */
export const studioCasting = (key: string, own: Dictionaries, ear?: VoiceEar) => new StudioCasting(voiceStudio(key), recognizer(), (script) => respell(script, dictionaryOf('elevenlabs', own)), ear)
export const studioPerformer = (key: string, own: () => Dictionaries): Performer => new StudioPerformer(voiceStudio(key), () => dictionaryOf('elevenlabs', own()))

/** One line of a Pokka story, acted by ElevenLabs with this voice. */
export const paidTake = (key: string, own: () => Dictionaries, project: Project, segment: Segment, voiceId: string) => actedTake(project, segment, voiceId, studioPerformer(key, own), recognizer(), assess)

/** Lines of a Pokka story, said by ElevenLabs as one talk. */
export const paidTalk = (key: string, own: () => Dictionaries, project: Project, segments: readonly Segment[], voices: Record<string, string>) =>
  actedTogether(project, segments, voices, voiceStudio(key), dictionaryOf('elevenlabs', own()), (segment) => studioPerformer(key, own).wordsOf(segment), recognizer(), assess)

/** The same take, heard again by the finer (paid) recogniser of ElevenLabs. */
export async function recheckedTake(key: string, own: Dictionaries, project: Project, segment: Segment, take: Take): Promise<Take> {
  const studio = take.by ?? (project.performer === 'elevenlabs' ? 'elevenlabs' : 'pokka')
  const words = take.voiceId === OWN_VOICE ? plainText(segment.text) : spokenText(heardText(plainText(segment.text), dictionaryOf(studio, own), segment.said), segment.mood)
  return { ...take, ...assess(words, take.audio, await new ElevenLabsRecognizer(key.trim()).transcribe(take.audio), take.seed, take.voiceId) }
}

/** A line said by the user, as a take in the voice of a character. */
export function changedTake(key: string, project: Project, segment: Segment, voiceId: string, recording: Samples, clean: boolean) {
  const studio = voiceStudio(key)
  return studioTake(project, segment, () => studio.change(voiceId, recording, clean), plainText(segment.text), recognizer(), assess)
}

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
