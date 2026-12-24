import type { Samples } from '@/domain/audio/signal'
import type { Direction } from '@/domain/casting/voiceBrief'
import type { Asset, Credit, Kind } from '@/domain/library/asset'
import type { Makeable } from '@/domain/library/soundBrief'
import type { assess, Take } from '@/domain/production/take'
import type { Project, ProjectSummary } from './project'

/** 0 to 1, with what is being done. */
export type OnProgress = (share: number, what: string) => void

/** A reference clip as the speech model sees it. */
export type VoiceLatents = Float32Array<ArrayBuffer>

export interface SpeechRequest {
  text: string
  voice: VoiceLatents
  seed: number
}

export interface SpeechModel {
  /** Loads the model, downloading it the first time. Safe to call again. */
  prepare(onProgress: OnProgress): Promise<void>
  encodeVoice(clip: Samples): Promise<VoiceLatents>
  speak(request: SpeechRequest): Promise<Samples>
}

export interface Recognizer {
  prepare(onProgress: OnProgress): Promise<void>
  transcribe(sound: Samples): Promise<string>
}

/** Measures a take (domain/production/take.ts), away from the page. */
export type Assess = (...take: Parameters<typeof assess>) => Promise<Take>

export interface VoicePreview {
  id: string
  audio: Samples
}

export interface StudioUsage {
  used: number
  limit: number
}

/** The voice is no longer in the user's account. */
export class VoiceGone extends Error {}

/** A paid service that invents a voice from a description and acts lines with it. */
export interface VoiceStudio {
  usage(): Promise<StudioUsage>
  /** Some new voices that say this text; it is charged once for all of them. */
  design(description: string, text: string): Promise<VoicePreview[]>
  /** Keeps a preview in the account and returns the id of the voice. */
  keep(preview: VoicePreview, name: string, description: string): Promise<string>
  /** Makes a voice like the one in a recording of at least 10 s, and returns its id. */
  copy(name: string, recording: Samples): Promise<string>
  act(voiceId: string, direction: Direction): Promise<Samples>
}

/** A sound to make from words. */
export interface SoundRequest {
  kind: Makeable
  /** What it sounds like, in English. */
  prompt: string
  seconds: number
  /** It will be repeated under a scene, so its end should flow into its start. */
  loop: boolean
}

export interface SoundGenerator {
  generate(request: SoundRequest): Promise<Samples>
}

/** The user's own collection of sounds, which every story can use. */
export interface AssetStore {
  list(): Promise<Asset[]>
  /** Nothing when only the description is kept, as for a sound that comes with the program. */
  sound(id: string): Promise<Samples | undefined>
  save(asset: Asset, sound?: Samples): Promise<void>
  remove(ids: readonly string[]): Promise<void>
}

/** A sound on the internet, before it is in the library. */
export interface FoundSound {
  id: string
  name: string
  /** What its page says it is about. */
  about: string
  seconds?: number
  /** An address to listen to and to download. */
  file: string
  credit: Credit
}

/** A place on the internet with sounds that may be used. */
export interface SoundSource {
  search(question: { words: string; kind?: Kind; page: number }, signal: AbortSignal): Promise<FoundSound[]>
}

export interface ProjectRepository {
  list(): Promise<ProjectSummary[]>
  load(id: string): Promise<Project | undefined>
  save(project: Project): Promise<void>
  saveTakes(project: Project, segmentId: string): Promise<void>
  remove(id: string): Promise<void>
}

export interface Message {
  role: 'user' | 'assistant'
  content: string
}

/** A language model that writes and corrects scripts. */
export interface Assistant {
  models(): Promise<string[]>
  /** The whole answer; `onText` gets it as it grows. */
  ask(messages: readonly Message[], onText: (soFar: string) => void, signal: AbortSignal): Promise<string>
}
