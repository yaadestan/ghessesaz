import { backgroundOf, hasBacking, lengthOf, NO_BACKING, partsOf, type Backing, type Clip } from '@/domain/production/timeline'
import type { Samples } from '@/domain/audio/signal'

export type ExportedFile = { path: string } & ({ sound: Samples } | { text: string })

const MP3 = '-c:a libmp3lame -b:a 192k'

const listOf = (track: number) => (track ? `parts${track + 1}.txt` : 'parts.txt')

/** ffmpeg commands that join the parts exactly as this program does. Lines that overlap are on tracks of their own. */
export function joinCommand(withBackground: boolean, tracks = 1): string {
  const inputs = [...Array.from({ length: tracks }, (_, i) => `-f concat -safe 0 -i ${listOf(i)}`), ...(withBackground ? ['-i background.wav'] : [])]
  const together = inputs.length > 1 ? `-filter_complex "${inputs.map((_, i) => `[${i}]`).join('')}amix=inputs=${inputs.length}:duration=longest:normalize=0" ` : ''
  return `ffmpeg -y ${inputs.join(' ')} ${together}${MP3} story.mp3`
}

/** Everything needed to finish the story in another program: a file for each line, its text, and scripts that join them. */
export function exportStory(clips: readonly Clip[], backing: Backing = NO_BACKING): ExportedFile[] {
  const name = (i: number) => `parts/${String(i + 1).padStart(3, '0')}.wav`
  const parts = partsOf(clips, backing)
  const tracks = Math.max(1, ...parts.map(({ track }) => track + 1))
  const command = joinCommand(hasBacking(backing), tracks)
  const files: ExportedFile[] = parts.map(({ sound }, i) => ({ path: name(i), sound }))
  if (hasBacking(backing)) files.push({ path: 'background.wav', sound: backgroundOf(backing, lengthOf(clips, backing)) })
  const lists = Array.from({ length: tracks }, (_, track) => ({ path: listOf(track), text: parts.flatMap((part, i) => (part.track === track ? [`file '${name(i)}'`] : [])).join('\n') + '\n' }))
  return [
    ...files,
    ...lists,
    { path: 'script.txt', text: clips.map((clip, i) => `${name(i)}\t${clip.speaker ?? '*'}\t${clip.label}`).join('\r\n') + '\r\n' },
    { path: 'join.bat', text: `cd /d "%~dp0"\r\n${command}\r\npause\r\n` },
    { path: 'join.sh', text: `#!/bin/sh\ncd "$(dirname "$0")"\n${command}\n` },
  ]
}
