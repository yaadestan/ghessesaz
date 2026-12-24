import { musicBed, partsOf, type Clip, type Music } from '@/domain/production/timeline'
import type { Samples } from '@/domain/audio/signal'

export type ExportedFile = { path: string } & ({ sound: Samples } | { text: string })

const MP3 = '-c:a libmp3lame -b:a 192k'

/** ffmpeg commands that join the parts exactly as this program does. */
export function joinCommand(withMusic: boolean): string {
  const parts = '-f concat -safe 0 -i parts.txt'
  return withMusic
    ? `ffmpeg -y ${parts} -i music.wav -filter_complex "[0][1]amix=inputs=2:duration=longest:normalize=0" ${MP3} story.mp3`
    : `ffmpeg -y ${parts} ${MP3} story.mp3`
}

/** Everything needed to finish the story in another program: a file for each line, its text, and scripts that join them. */
export function exportStory(clips: readonly Clip[], music?: Music): ExportedFile[] {
  const name = (i: number) => `parts/${String(i + 1).padStart(3, '0')}.wav`
  const command = joinCommand(Boolean(music))
  const parts = partsOf(clips, music)
  const files: ExportedFile[] = parts.map((sound, i) => ({ path: name(i), sound }))
  if (music) files.push({ path: 'music.wav', sound: musicBed(music, parts.reduce((sum, part) => sum + part.length, 0)) })
  return [
    ...files,
    { path: 'parts.txt', text: parts.map((_, i) => `file '${name(i)}'`).join('\n') + '\n' },
    { path: 'script.txt', text: clips.map((clip, i) => `${name(i)}\t${clip.speaker ?? '*'}\t${clip.label}`).join('\r\n') + '\r\n' },
    { path: 'join.bat', text: `cd /d "%~dp0"\r\n${command}\r\npause\r\n` },
    { path: 'join.sh', text: `#!/bin/sh\ncd "$(dirname "$0")"\n${command}\n` },
  ]
}
