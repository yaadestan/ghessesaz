/** Stories and their script. */
import { describedSounds } from '@/application/makeSounds'
import { clipOf, validTakes } from '@/application/project'
import { plainText } from '@/domain/story/delivery'
import { moodFromDirection, MOOD_IDS, MOODS, type Mood } from '@/domain/story/mood'
import { parseScript } from '@/domain/story/scriptParser'
import { CHECKLIST, findFaults, type Finding } from '@/domain/story/findings'
import { scriptPrompt } from '@/domain/story/scriptPrompt'
import { reviewScript } from '@/domain/story/scriptReview'
import { DEFAULT_WISHES, partsOf, type PromptWishes } from '@/domain/story/promptWishes'
import * as script from '@/domain/story/script'
import { charactersOf, isSpeech, moodsOf, type Entry, type Speech } from '@/domain/story/story'
import { isSound } from '@/domain/production/take'
import type { PerformerName } from '@/domain/story/delivery'
import { unpack } from '@/infrastructure/storage/backupFile'
import { confirmed } from '../ask'
import { useDesk } from '../stores/desk'
import { usePronunciation } from '../stores/pronunciation'
import { useProduction } from '../stores/production'
import { repository } from '../services'
import { useStory } from '../stores/story'
import { useTroupe } from '../stores/troupe'
import { askedOfUser, entryOf, look, openStory, Refusal, sameStory, short, speechOf, type Context } from './context'

type Args = { id: string }

/** Shows the studio with the story, so that the user sees the work. */
export function showDesk() {
  if (location.hash !== '#desk') location.hash = 'desk'
}

export function moodNamed(name: string): Mood {
  const mood = moodFromDirection(name)
  if (!mood) throw new Refusal(`"${name}" is no mood. Use one of: ${MOOD_IDS.map((id) => `${id} (${MOODS[id]})`).join(', ')}.`)
  return mood
}

export function summary() {
  const story = useStory()
  const { project } = story
  const sounds = describedSounds(project)
  const made = story.segments.filter((segment) => validTakes(project, segment).length).length
  return {
    story_id: project.id,
    title: project.title,
    performer: project.performer,
    lines: project.entries.filter(isSpeech).length,
    pieces: { total: story.segments.length, made, missing: story.segments.length - made, note: 'A piece is one or more lines of a character in a row with the same mood; it is made and measured as one.' },
    characters: story.characters.map((name) => ({
      name,
      lines: project.entries.filter((entry) => isSpeech(entry) && entry.speaker === name).length,
      moods: moodsOf(project.entries, name),
      voice: project.performer === 'elevenlabs' ? (project.studioVoices[name] ? 'chosen' : 'chosen when first made (costs credit)') : clipOf(project, name, 'neutral') ? 'cast' : 'MISSING',
    })),
    ...(story.guesses > 0 && { guessed_speakers: story.guesses }),
    ...(story.misread.length > 0 && { words_known_to_be_misread: story.misread.map(({ word, use }) => `${word} → ${use}`) }),
    sounds: { described: sounds.length, made: sounds.filter(({ made }) => made).length },
  }
}

function lineOf(entry: Entry, n: number) {
  const story = useStory()
  const id = short(entry.id)
  if (entry.kind === 'pause') return { n, id, kind: 'pause', seconds: entry.seconds }
  if (entry.kind === 'cue') return { n, id, kind: 'sound', label: entry.label, seconds: entry.seconds, prompt: entry.prompt, made: Boolean(story.project.cueSounds[entry.id]) }
  if (entry.kind === 'ambience') return { n, id, kind: 'background', label: entry.label || '(ends the background)', prompt: entry.prompt, made: Boolean(story.project.cueSounds[entry.id]) }
  const segment = useDesk().segmentOf.get(entry.id)
  const take = segment && story.chosen.get(segment.id)
  return {
    n,
    id,
    speaker: entry.speaker,
    mood: entry.mood,
    text: entry.text,
    sound: !take ? 'missing' : isSound(take) ? 'made' : 'suspect',
    ...(segment && segment.lineIds.length > 1 && { one_piece_with: segment.lineIds.filter((other) => other !== entry.id).map(short) }),
    ...(!entry.certain && { speaker_guessed: true }),
    ...(entry.said?.length && { said: entry.said }),
  }
}

export function review(source: string, performer: PerformerName, minutes?: number) {
  let n = 0
  const entries = parseScript(source, () => String(n++))
  const wishes = { ...DEFAULT_WISHES, performer, minutes, intro: 'none' as const, outro: 'none' as const, voices: false, music: false, sounds: 'few' as const }
  return { entries, problems: entries.some(isSpeech) ? reviewScript(source, wishes).map(({ request }) => request) : ['No spoken line was found. Every spoken line must be "Name (mood): text".'] }
}

const NUMBERS = /[\d۰-۹]|(?<!\p{L})(?:دو|سه|چهار|پنج|شش|هفت|هشت)(?!\p{L})/u

/** Findings with what names their line: its short id in the open story, its place in a draft. */
function shown(findings: readonly Finding[], entries: readonly Entry[], inStory: boolean, most = 60) {
  const at = new Map(entries.map((entry, n) => [entry.id, { n, entry }]))
  const name = (id: string) => (inStory ? short(id) : id)
  return findings.slice(0, most).map(({ id, fix, ...rest }) => {
    const found = id === undefined ? undefined : at.get(id)
    return {
      ...(found && { ...(inStory ? { line_id: short(id!) } : { entry: found.n }), ...(isSpeech(found.entry) && { line: `${found.entry.speaker}: ${found.entry.text.slice(0, 60)}` }) }),
      ...rest,
      // A correction is for story_edit, which works on a story; a draft is corrected in its text.
      ...(fix && inStory && { fix: { ...fix, ...('id' in fix && { id: name(fix.id) }), ...('ids' in fix && { ids: fix.ids.map(name) }), ...('after' in fix && { after: name(fix.after) }) } }),
      ...(fix && !inStory && 'text' in fix && { suggestion: fix.text }),
    }
  })
}

function diagnosis(entries: readonly Entry[], performer: PerformerName, inStory: boolean, minutes?: number) {
  const findings = findFaults(entries, performer, minutes)
  const counted = entries.filter((entry): entry is Speech => isSpeech(entry) && NUMBERS.test(entry.text))
  return {
    ok: !findings.some(({ severity }) => severity !== 'hint'),
    found: findings.length,
    findings: shown(findings, entries, inStory),
    ...(counted.length && { lines_with_numbers: counted.slice(0, 30).map(({ id, text }) => `${inStory ? short(id) : id}: ${text}`) }),
    judge_yourself: CHECKLIST,
  }
}

/** What story_edit did: each line before and after, and which lines lost their sound. */
function difference(before: readonly Entry[], after: readonly Entry[], sounded: ReadonlySet<string>) {
  const old = new Map(before.map((entry) => [entry.id, entry]))
  const now = new Set(after.map(({ id }) => id))
  const fields = ['speaker', 'mood', 'text', 'seconds', 'label', 'prompt'] as const
  const changed = after.flatMap((entry) => {
    const was = old.get(entry.id) as Record<string, unknown> | undefined
    const is = entry as unknown as Record<string, unknown>
    const differing = was ? fields.filter((field) => was[field] !== is[field]) : []
    return differing.length ? [{ id: short(entry.id), before: Object.fromEntries(differing.map((f) => [f, was![f]])), after: Object.fromEntries(differing.map((f) => [f, is[f]])) }] : []
  })
  const story = useStory()
  const lost = story.segments.filter((segment) => !validTakes(story.project, segment).length).flatMap(({ lineIds }) => lineIds.filter((id) => sounded.has(id) || !old.has(id)))
  return {
    changed,
    added: after.filter(({ id }) => !old.has(id)).map((entry) => lineOf(entry, after.indexOf(entry))),
    removed: before.filter(({ id }) => !now.has(id)).map((entry) => ({ id: short(entry.id), ...(isSpeech(entry) && { text: entry.text }) })),
    make_again: lost.map(short),
  }
}
const soundedLines = () => {
  const story = useStory()
  return new Set(story.segments.filter((segment) => validTakes(story.project, segment).length).flatMap(({ lineIds }) => lineIds))
}

const refuseWhileMaking = () => {
  if (useProduction().running) throw new Refusal('Lines are being made for the open story. Wait (progress) or stop first.')
}

function applyOp(op: Record<string, any>, added: string[]) {
  const story = useStory()
  const { entries } = story.project
  const need = (name: string): any => {
    if (op[name] === undefined) throw new Refusal(`The op "${op.op}" needs "${name}".`)
    return op[name]
  }
  if (op.expect !== undefined) {
    const line = speechOf(need('id'))
    if (line.text !== op.expect) throw new Refusal(`Line ${short(line.id)} is no longer what you read; it says «${line.text}». Read it again.`)
  }
  switch (op.op) {
    case 'set': {
      const entry = entryOf(need('id'))
      const by: Record<string, unknown> = {}
      const allowed: Record<Entry['kind'], string[]> = { speech: ['speaker', 'mood', 'text'], pause: ['seconds'], cue: ['seconds', 'label', 'prompt'], ambience: ['label', 'prompt'] }
      for (const name of ['speaker', 'mood', 'text', 'seconds', 'label', 'prompt']) {
        if (op[name] === undefined) continue
        if (!allowed[entry.kind].includes(name)) throw new Refusal(`A ${entry.kind} has no "${name}"; it has: ${allowed[entry.kind].join(', ')}.`)
        by[name] = name === 'mood' ? moodNamed(op[name]) : op[name]
      }
      if (!Object.keys(by).length) throw new Refusal('"set" changes nothing: give speaker, mood, text, seconds, label or prompt.')
      if (by.speaker !== undefined) Object.assign(by, { speaker: speakerName(by.speaker as string), certain: true })
      if (by.text !== undefined && !plainText(by.text as string).trim()) throw new Refusal('A line needs words; delete it instead.')
      return void story.editEntry(entry.id, by)
    }
    case 'insert': {
      const lines = parseScript(`راوی: .\n${need('script')}`, () => crypto.randomUUID())
      if (!lines.length) throw new Refusal('The script of "insert" has no line that can be read.')
      const after = op.after === 'start' ? undefined : op.after ? entryOf(op.after).id : entries.at(-1)?.id
      added.push(...lines.map(({ id }) => short(id)))
      return void story.change({ entries: script.insertAfter(story.project.entries, after, ...lines) })
    }
    case 'delete': {
      const gone = new Set((op.ids ?? [need('id')]).map((id: string) => entryOf(id).id))
      return void story.change({ entries: entries.filter(({ id }) => !gone.has(id)) })
    }
    case 'move':
      return void story.moveEntry(entryOf(need('id')).id, op.before ? entryOf(op.before).id : undefined)
    case 'split': {
      const line = speechOf(need('id'))
      const at = line.text.indexOf(need('at_words'))
      if (at <= 0) throw new Refusal(`«${op.at_words}» is not inside «${line.text}» after its start.`)
      return void added.push(short(story.split(line.id, at)))
    }
    case 'rename': {
      const from = need('from')
      if (!story.characters.includes(from)) throw new Refusal(`Nobody is called «${from}». The speakers: ${story.characters.join('، ')}.`)
      return void story.rename(from, speakerName(need('to')))
    }
    case 'title':
      return void story.retitle(need('text'))
    case 'replace_script': {
      const source = need('script')
      if (!review(source, story.project.performer).entries.some(isSpeech)) throw new Refusal('The new script has no spoken line.')
      return void story.analyse(source)
    }
  }
}
function speakerName(name: string) {
  const trimmed = name.trim()
  if (!trimmed || /[:«»"\n]/u.test(trimmed)) throw new Refusal(`"${name}" cannot be a character's name.`)
  return trimmed
}

export const storyTools = {
  async story_list() {
    const story = useStory()
    const stories = await repository.list()
    return { open: story.project.entries.length ? story.project.id : null, stories: stories.map(({ id, title, changedAt }) => ({ id, title, changed: new Date(changedAt).toISOString() })) }
  },

  async story_open({ id }: Args) {
    const story = useStory()
    if (story.project.id !== id) {
      refuseWhileMaking()
      if (!(await repository.load(id))) throw new Refusal(`There is no story "${id}" in this browser (story_list).`)
      await story.open(id)
    }
    look()
    showDesk()
    return summary()
  },

  async story_new({ script: source, backup_path, title, ready_voices }: { script?: string; backup_path?: string; title?: string; ready_voices?: boolean }, { files }: Context) {
    refuseWhileMaking()
    const story = useStory()
    if (backup_path) {
      const { project, dictionaries } = unpack(new Uint8Array(await files.backup_path!.bytes()), crypto.randomUUID())
      usePronunciation().adopt(dictionaries)
      await story.restore(project)
      if (title) await story.retitle(title)
      look()
      showDesk()
      return summary()
    }
    if (!source?.trim()) throw new Refusal('Give "script" or "backup_path".')
    const { entries, problems } = review(source, 'pokka')
    if (!entries.some(isSpeech)) throw new Refusal(problems[0]!)
    if (!(await story.begin(source))) throw new Refusal(story.problem || 'The user opened another story meanwhile. Try again.')
    if (ready_voices !== false) await useTroupe().castReady()
    if (title) await story.change({ title })
    look()
    showDesk()
    const faults = findFaults(story.project.entries, story.project.performer)
    return {
      ...summary(),
      ...(problems.length && { problems_in_the_script: problems }),
      ...(faults.length && { found: faults.length, findings: shown(faults, story.project.entries, true, 15) }),
      next: 'Correct what needs it (script_check, story_edit), then story_read, cast_read, and produce a few lines.',
    }
  },

  async story_delete({ id }: Args) {
    refuseWhileMaking()
    const story = useStory()
    const found = (await repository.list()).find((known) => known.id === id)
    if (!found) throw new Refusal(`There is no story "${id}" (story_list).`)
    return askedOfUser('delete a story', async () => {
      if (!(await confirmed(`«${found.title}» پاک شود؟`, 'پاک کن', 'متن، صداها و برداشت‌هایش برای همیشه پاک می‌شوند. هر چه در کتابخانه است می‌ماند.'))) return 'declined by the user'
      await story.remove(id)
      return 'deleted'
    })
  },

  story_read({ offset = 0, limit = 40, ids }: { offset?: number; limit?: number; ids?: string[] }) {
    const story = openStory()
    look()
    const { entries } = story.project
    const wanted = ids && new Set(ids.map((id) => entryOf(id).id))
    const page = wanted ? entries.filter(({ id }) => wanted.has(id)) : entries.slice(offset, offset + limit)
    const next = !wanted && offset + page.length < entries.length ? offset + page.length : undefined
    return { ...(offset === 0 && !wanted && summary()), entries_total: entries.length, ...(next !== undefined && { next_offset: next }), entries: page.map((entry) => lineOf(entry, entries.indexOf(entry))) }
  },

  story_edit({ ops }: { ops: Record<string, any>[] }) {
    const story = sameStory()
    if (ops.some(({ op }) => op === 'replace_script')) refuseWhileMaking()
    const added: string[] = []
    const [before, sounded] = [story.project.entries, soundedLines()]
    story.asOne(() => {
      ops.forEach((op, i) => {
        try {
          applyOp(op, added)
        } catch (problem) {
          if (problem instanceof Refusal) throw new Refusal(`ops[${i}]: ${problem.message} Nothing was changed.`)
          throw problem
        }
      })
    })
    showDesk()
    const diff = difference(before, story.project.entries, sounded)
    const made = story.segments.filter((segment) => validTakes(story.project, segment).length).length
    return {
      done: ops.length,
      ...(added.length && { new_ids: added }),
      ...diff,
      pieces_without_sound: story.segments.length - made,
      characters: charactersOf(story.project.entries),
      ...(diff.make_again.length && { next: 'produce these lines; all other takes are kept.' }),
    }
  },

  script_brief(args: Record<string, any>) {
    const { idea, characters, tone_wish, ...chosen } = args
    const wishes: PromptWishes = {
      ...DEFAULT_WISHES,
      task: 'write',
      ...(chosen as Partial<PromptWishes>),
      ...(characters !== undefined && { cast: characters }),
      ...(tone_wish && { tone: 'custom', toneWish: tone_wish }),
    }
    const parts = partsOf(wishes)
    return {
      brief: scriptPrompt(idea, wishes),
      next: `Write the script yourself as the brief says${parts > 1 ? ` (in ${parts} parts; join them)` : ''}, check it with script_check (same performer and minutes), correct it, then story_new.`,
    }
  },

  script_check({ script: source, performer, minutes }: { script?: string; performer?: PerformerName; minutes?: number }) {
    if (source === undefined) {
      const story = openStory()
      look()
      return diagnosis(story.project.entries, performer ?? story.project.performer, true, minutes)
    }
    const { entries, problems } = review(source, performer ?? 'pokka', minutes)
    const spoken = entries.filter(isSpeech)
    const faults = diagnosis(entries, performer ?? 'pokka', false, minutes)
    return {
      ...faults,
      ok: faults.ok && problems.length === 0,
      problems,
      speakers: charactersOf(entries).map((name) => ({ name, lines: spoken.filter(({ speaker }) => speaker === name).length, moods: moodsOf(entries, name) })),
      lines: spoken.length,
      guessed_speakers: spoken.filter(({ certain }) => !certain).map(({ speaker, text }) => `${speaker}: ${text}`).slice(0, 10),
      sounds: entries.filter(({ kind }) => kind === 'cue' || kind === 'ambience').length,
    }
  },

  history({ action, steps = 1 }: { action: 'undo' | 'redo'; steps?: number }) {
    const story = sameStory()
    let done = 0
    for (; done < steps && (action === 'undo' ? story.canUndo : story.canRedo); done++) void (action === 'undo' ? story.undo() : story.redo())
    if (!done) throw new Refusal(`There is nothing to ${action}.`)
    return { [action === 'undo' ? 'undone' : 'redone']: done, can_undo: story.canUndo, can_redo: story.canRedo, ...summary() }
  },
}
