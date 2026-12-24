import type { Assistant, Message } from './ports'
import { NEXT_PART, partsOf, WORDS_A_MINUTE, type PromptWishes } from '@/domain/story/promptWishes'
import { scriptPrompt } from '@/domain/story/scriptPrompt'
import { correctionPrompt, isScript, spokenWords, type Flaw } from '@/domain/story/scriptReview'
import { plotFlaws, storyCheckPrompt } from '@/domain/story/storyCheck'

/** Gets the script so far, whenever there is more of it. */
type OnText = (script: string) => void

const PIECE = 900 // spoken words; more than this does not come back whole in one answer

/** Assistants put the script in a code block, and now and then a sentence around it. */
export function bareScript(answer: string): string {
  const opened = answer.indexOf('```')
  if (opened < 0) return answer.trim()
  const from = answer.indexOf('\n', opened)
  if (from < 0) return ''
  const to = answer.indexOf('\n```', from)
  return answer.slice(from + 1, to < 0 ? undefined : to).trim()
}
const joined = (parts: readonly string[]) => parts.filter(Boolean).join('\n')

async function answerTo(assistant: Assistant, messages: readonly Message[], before: readonly string[], onText: OnText, signal: AbortSignal): Promise<string> {
  const answer = await assistant.ask(messages, (text) => onText(joined([...before, bareScript(text)])), signal)
  const script = bareScript(answer)
  if (!isScript(script)) throw new Error(`این مدل فیلم‌نامه ننوشت. جوابش: «${answer.trim().slice(0, 160)}»`)
  return script
}

/** Has the script written, part by part. The words are counted here after each part, because assistants cannot count their own. */
export async function writeScript(assistant: Assistant, story: string, wishes: PromptWishes, onText: OnText, signal: AbortSignal): Promise<string> {
  const count = partsOf(wishes)
  const target = (wishes.minutes ?? 0) * WORDS_A_MINUTE
  const messages: Message[] = [{ role: 'user', content: scriptPrompt(story, wishes) }]
  const parts: string[] = []
  while (parts.length < count) {
    const part = await answerTo(assistant, messages, parts, onText, signal)
    parts.push(part)
    if (parts.length === count) break
    const written = spokenWords(joined(parts))
    const left = Math.max(150, Math.round((target - written) / (count - parts.length)))
    messages.push({ role: 'assistant', content: part }, { role: 'user', content: `${NEXT_PART}\n(So far there are ${written} spoken words. Part ${parts.length + 1} of ${count} should have about ${left}${parts.length + 1 === count ? ' and finish the story' : ''}.)` })
  }
  return joined(parts)
}

/** Pieces that end before a silence, so that a scene stays whole. */
export function piecesOf(script: string, most = PIECE): string[] {
  const whole = spokenWords(script)
  const each = whole / Math.max(1, Math.ceil(whole / most))
  const pieces: string[][] = [[]]
  let words = 0
  for (const line of script.split('\n')) {
    if (words >= each * 0.85 && /^\s*~/u.test(line)) {
      pieces.push([])
      words = 0
    }
    pieces.at(-1)!.push(line)
    words += spokenWords(line)
  }
  return pieces.map((lines) => lines.join('\n'))
}

/** Has the plot read again by itself: an assistant finds holes in a finished script that it does not see while writing. */
export async function checkStory(assistant: Assistant, script: string, signal: AbortSignal): Promise<Flaw[]> {
  const answer = await assistant.ask([{ role: 'user', content: storyCheckPrompt(script) }], () => {}, signal)
  const found = plotFlaws(answer)
  if (!found) throw new Error(`این مدل داستان را بررسی نکرد. جوابش: «${answer.trim().slice(0, 160)}»`)
  return found
}

/** Has the flaws corrected in the assistant's own words, a piece at a time when the script is long. */
export async function correctScript(assistant: Assistant, story: string, wishes: PromptWishes, script: string, flaws: readonly Flaw[], onText: OnText, signal: AbortSignal): Promise<string> {
  const pieces = piecesOf(script)
  const share = wishes.minutes ? (wishes.minutes * WORDS_A_MINUTE) / spokenWords(script) : 1
  const asked: Message[] = [{ role: 'user', content: scriptPrompt(story, wishes) }, { role: 'assistant', content: script }]
  const done: string[] = []
  for (const piece of pieces) {
    const words = spokenWords(piece)
    const only = `

The script is long, so correct it in ${pieces.length} pieces. Answer now with piece ${done.length + 1} only, corrected. It has ${words} spoken words now${wishes.minutes ? ` and should have about ${Math.round(words * share)}` : ''}:
<piece>
${piece}
</piece>`
    done.push(await answerTo(assistant, [...asked, { role: 'user', content: correctionPrompt(flaws) + (pieces.length > 1 ? only : '') }], done, onText, signal))
  }
  return joined(done)
}
