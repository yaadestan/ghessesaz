import { AudioWaveform, FileAudio, Mic, Music } from '@lucide/vue'
import type { Component } from 'vue'
import type { Kind } from '@/domain/library/asset'

export const KIND_ICONS: Record<Kind, Component> = { voice: Mic, effect: FileAudio, ambience: AudioWaveform, music: Music }
