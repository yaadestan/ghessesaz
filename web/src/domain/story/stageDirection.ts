import type { Cue, Pause } from './story'

const ALONE = /^(?:\[([^[\]]+)\]|[(（]([^()（）]+)[)）])$/u
const PAUSE = /^(?:مکث|سکوت|pause|silence)(?!\p{L})\s*:?\s*(?<how>کوتاه|بلند|طولانی|short|long)?\s*(?:(?<number>\d+(?:\.\d+)?)|(?<word>نیم|یک|یه|دو|سه|چهار|پنج))?\s*(?:ثانیه(?:\s?ای)?|s|sec(?:ond)?s?)?$/iu
/** «صدا: رعد» is called «رعد», and «صدای در» stays «صدای در». */
const SOUND = /^(?:(?:افکت|صدا|جلوه صوتی|sound(?: effect)?|sfx)\s*:\s*(?<named>.+)|(?<whole>(?:صدای|موسیقی|آهنگ|music)(?!\p{L}).*))$/iu
const SECONDS: Record<string, number> = { کوتاه: 0.5, short: 0.5, بلند: 2, طولانی: 2, long: 2, نیم: 0.5, یک: 1, یه: 1, دو: 2, سه: 3, چهار: 4, پنج: 5 }
const CUE_SECONDS = 4

/** A line that is only a direction in brackets, as plays have them: a pause or a sound. Other directions are for actors who are seen. */
export function stageDirection(line: string): Omit<Pause, 'id'> | Omit<Cue, 'id'> | undefined {
  const alone = ALONE.exec(line)
  const said = (alone?.[1] ?? alone?.[2])?.trim()
  if (!said) return undefined
  const pause = PAUSE.exec(said)?.groups
  if (pause) return { kind: 'pause', seconds: Number(pause.number ?? SECONDS[pause.word ?? pause.how ?? ''] ?? 1) }
  const sound = SOUND.exec(said)?.groups
  const label = (sound?.named ?? sound?.whole)?.trim()
  return label ? { kind: 'cue', label, seconds: CUE_SECONDS, ...(/^[\x20-\x7e]+$/u.test(label) && { prompt: label }) } : undefined
}
