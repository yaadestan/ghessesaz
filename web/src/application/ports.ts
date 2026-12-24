import type { Samples } from '@/domain/audio/signal'
import type { Direction } from '@/domain/casting/voiceBrief'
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

export interface VoicePreview {
  id: string
  audio: Samples
}

export interface StudioUsage {
  used: number
  limit: number
}

/** A paid service that invents a voice from a description and acts lines with it. */
export interface VoiceStudio {
  usage(): Promise<StudioUsage>
  design(description: string): Promise<VoicePreview[]>
  /** Keeps a preview in the account and returns the id of the voice. */
  keep(preview: VoicePreview, name: string, description: string): Promise<string>
  act(voiceId: string, direction: Direction): Promise<Samples>
}

export interface ProjectRepository {
  list(): Promise<ProjectSummary[]>
  load(id: string): Promise<Project | undefined>
  save(project: Project): Promise<void>
  saveTakes(project: Project, segmentId: string): Promise<void>
  remove(id: string): Promise<void>
}
