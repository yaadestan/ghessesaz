/** What every tool works with: the open story, short line ids, jobs that outlast a call, and the user's answers. */
import { watch } from 'vue'
import { isSpeech, type Entry } from '@/domain/story/story'
import { question } from '../ask'
import { useStory } from '../stores/story'

/** A mistake the agent can do something about; its message goes back as the tool's error. */
export class Refusal extends Error {}

export interface FileArg {
  name: string
  bytes(): Promise<ArrayBuffer>
}

export interface Context {
  /** The files the agent named, read by the engine. */
  files: Record<string, FileArg>
  /** Puts a file into the export folder and returns its path. */
  save(file: Blob, name: string): Promise<string>
}

export const SHORT_ID = 8
export const short = (id: string) => id.slice(0, SHORT_ID)

/** The story that the agent last looked at; editing another one would be a mistake. */
let seen = ''
export const look = () => (seen = useStory().project.id)

export function openStory() {
  const story = useStory()
  if (!story.project.entries.length) throw new Refusal('No story is open. Use story_list and story_open, or story_new.')
  return story
}
export function sameStory() {
  const story = openStory()
  if (seen && seen !== story.project.id) throw new Refusal(`The user opened another story («${story.project.title}»). Call story_read before changing it.`)
  look()
  return story
}

export function entryOf(id: string): Entry {
  const { entries } = useStory().project
  const found = entries.filter((entry) => entry.id === id || (id.length >= 6 && entry.id.startsWith(id)))
  if (found.length !== 1) throw new Refusal(`No line has the id "${id}". Ids come from story_read and change only when a line is deleted.`)
  return found[0]!
}
export function speechOf(id: string) {
  const entry = entryOf(id)
  if (!isSpeech(entry)) throw new Refusal(`"${id}" is a ${entry.kind}, not a spoken line.`)
  return entry
}
/** The segments that hold these lines, each once, in the order of the story. */
export function segmentsFor(ids: readonly string[]) {
  const wanted = new Set(ids.map((id) => speechOf(id).id))
  return useStory().segments.filter(({ lineIds }) => lineIds.some((id) => wanted.has(id)))
}
export const segmentFor = (id: string) => segmentsFor([id])[0]!

// Jobs
interface Job {
  what: string
  done: boolean
  result?: unknown
  error?: string
}
const jobs: Job[] = []
const settled = new WeakMap<Job, Promise<void>>()

export function job(what: string, work: () => Promise<unknown>): Job {
  if (jobs.some((known) => known.what === what && !known.done)) throw new Refusal(`"${what}" is already running. Ask progress for it.`)
  const made: Job = { what, done: false }
  jobs.push(made)
  if (jobs.length > 12) jobs.splice(0, jobs.findIndex(({ done }) => done) + 1)
  settled.set(
    made,
    work().then(
      (result) => void Object.assign(made, { done: true, result }),
      (problem: unknown) => void Object.assign(made, { done: true, error: problem instanceof Error ? problem.message : String(problem) }),
    ),
  )
  return made
}
/** What is running, and the last few that ended. */
export const jobList = () => jobs.filter((known, index) => !known.done || index >= jobs.length - 3).map((known) => ({ ...known }))
export const running = () => jobs.filter(({ done }) => !done)

const pause = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds))

/** Waits for a job, but not longer than this, and not while the page waits for the user. */
export async function settle(made: Job, seconds: number) {
  const asked = new Promise<void>((resolve) => {
    const stop = watch(question, (now) => now && (stop(), resolve()))
  })
  await Promise.race([settled.get(made)!, asked, pause(seconds * 1000)])
  return { ...made, ...(waiting() && { waiting_for_user: waiting() }) }
}

// Questions that only the user can answer
export const ASKED = 'یک دستیار می‌خواهد این کار را انجام دهد.'
export const waiting = () => (question.value ? { question: question.value.title, ...(question.value.detail && { detail: question.value.detail }), note: 'Only the user can answer this, in the studio page. Tell them, then call progress with wait_seconds.' } : undefined)

export let lastAnswer: 'approved' | 'declined' | undefined
export const forgetAnswer = () => (lastAnswer = undefined)

/** Starts something that asks the user before it spends or destroys anything, and returns as soon as the question is on screen. */
export async function askedOfUser(what: string, work: () => Promise<unknown>, seconds = 15) {
  if (question.value) throw new Refusal(`The page is already asking the user: «${question.value.title}». Wait for their answer (progress).`)
  forgetAnswer()
  const stop = watch(question, (asked) => {
    if (!asked || asked.detail?.startsWith(ASKED)) return
    const { answer } = asked
    question.value = { ...asked, detail: `${ASKED} ${asked.detail ?? ''}`.trim(), answer: (reply) => ((lastAnswer = reply === undefined ? 'declined' : 'approved'), answer(reply)) }
  })
  const made = job(what, () => work().finally(stop))
  return settle(made, seconds)
}
