import type { Samples } from '@/domain/audio/signal'
import type { VoicePrint } from '@/domain/casting/likeness'
import type { Direction } from '@/domain/casting/voiceBrief'
import type { Asset, Credit, Kind } from '@/domain/library/asset'
import type { Makeable } from '@/domain/library/soundBrief'
import type { assess, Take } from '@/domain/production/take'
import type { HeardWord } from '@/domain/text/passage'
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

/** Tells voices apart. */
export interface VoicePrinter {
  print(sound: Samples): Promise<VoicePrint>
}

/** What the settled voice was looked for with; the same search has the same answer. */
export interface VoiceSearch {
  sounds: readonly Samples[]
  how: string
}

/** Remembers the settled voices, so that a voice is looked for once and not again in every story. */
export interface VoiceMemory {
  find(search: VoiceSearch): Promise<Samples | undefined>
  keep(search: VoiceSearch, sound: Samples): Promise<void>
}

export interface Recognizer {
  prepare(onProgress: OnProgress): Promise<void>
  transcribe(sound: Samples): Promise<string>
  /** With the time of each word, where it can tell. */
  words?(sound: Samples): Promise<HeardWord[]>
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
  plan?: string
  /** When the used credits start again at nothing. */
  resetsAt?: number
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
  /** Several lines said as one talk, each speaker reacting to the one before; the sounds come back line by line. */
  converse(lines: readonly (Direction & { voiceId: string })[]): Promise<Samples[]>
  /** Says what a recording says, with its acting and timing, in another voice. It is charged by the length of the recording. */
  change(voiceId: string, recording: Samples, clean: boolean): Promise<Samples>
}

/** A ready voice of the studio: one in the user's account, or one that others share. */
export interface ListedVoice {
  id: string
  name: string
  about: string
  /** Gender, age, language and the like, as the service words them. */
  labels: string[]
  /** An address of a short sample; listening is free. */
  preview?: string
  /** The sharer's public id; only of a shared voice that is not in the account yet. */
  owner?: string
  /** Days of warning before a shared voice is taken away; 0 is none. Nothing for a voice of the user's own. */
  notice?: number
  /** A line that costs one credit a letter costs this many times that with this voice. */
  rate?: number
  freeAllowed?: boolean
  /** What is said with it is checked by the service. */
  moderated?: boolean
  /** Why it cannot be added to this account. */
  blocked?: string
}

export interface VoiceQuestion {
  words: string
  language?: string
  gender?: string
  age?: string
  useCase?: string
}

export interface VoicePage {
  voices: ListedVoice[]
  /** To ask for what comes after these; nothing at the end. */
  next?: string
}

export interface VoiceShelf {
  mine(question: VoiceQuestion, after?: string): Promise<VoicePage>
  shared(question: VoiceQuestion, after?: string): Promise<VoicePage>
  /** Puts a shared voice into the account, where it takes a place, and returns its id there. */
  add(voice: ListedVoice, name: string): Promise<string>
}

/** A sound to make from words. */
export interface SoundRequest {
  kind: Makeable
  /** What it sounds like, in English. */
  prompt: string
  seconds: number
  /** It will be repeated under a scene, so its end should flow into its start. */
  loop: boolean
  /** How closely the words are followed, from 0 to 1; only some makers can be told. */
  influence?: number
}

/** A paid service that keeps the voice of a recording and takes away noise and music. */
export interface SoundCleaner {
  isolate(recording: Samples): Promise<Samples>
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

export type KeptKind = 'stories' | 'assets'

/** A document of the folder on this computer. */
export interface Kept {
  kind: KeptKind
  id: string
  title: string
  changedAt: number
  savedAt: number
  /** Changes with the content. */
  revision: string
  /** Removed by the user; it stays until they delete it for good. */
  removed: boolean
  /** The story that this one parted from, after two browsers changed it. */
  copyOf: string | null
}

/** A folder on this computer that keeps copies of what is in the browser. */
export interface DiskShelf {
  list(): Promise<{ folder: string; documents: Kept[] }>
  /** Stores those that are not there yet, and names them all. */
  keepSounds(sounds: readonly Samples[]): Promise<string[]>
  sound(name: string): Promise<Samples>
  /** `base` is the revision that was changed. When it is not the one that is there, nothing is written and `done` is false. */
  put(kind: KeptKind, id: string, document: { title: string; changedAt: number; base?: string; copyOf?: string; sounds: string[]; content: string }): Promise<{ done: boolean; revision: string }>
  /** The content, as JSON. */
  read(kind: KeptKind, id: string): Promise<string>
  setRemoved(kind: KeptKind, id: string, removed: boolean, base?: string): Promise<void>
  delete(kind: KeptKind, id: string): Promise<void>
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

/** A folder of the user's voices outside of the browser; see domain/library/voiceFolder.ts for its layout. */
export interface VoiceFolder {
  /** `complete`: nothing that is in the folder is missing from the list. */
  list(): Promise<{ folder: string; files: { path: string; size: number; changedAt: number }[]; cards: { path: string; text: string }[]; complete?: boolean }>
  read(path: string): Promise<ArrayBuffer>
  /** Opens it in the window of the system. */
  show(): Promise<void>
}
