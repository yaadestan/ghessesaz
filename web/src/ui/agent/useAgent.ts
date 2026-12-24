/**
 * The page's side of the MCP server: while the user's switch is on, it asks the engine for the agent's calls, runs them and answers.
 * With several pages open, the one where the switch was turned on last (or «همین برگه» was pressed) does the work.
 */
import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { TOOLS } from './catalog'
import type { Context, FileArg } from './context'
import { run } from './run'

const KEY = 'ghessesaz-agent'
const BUSY = 30_000 // ms an agent counts as at work after its last call

interface Call {
  id: string
  tool: string
  args: Record<string, unknown>
  client: string
  files: Record<string, { ticket: string; name: string }>
  upload: string | null
}

/** What the user needs to connect an assistant. */
export interface Connection {
  url: string
  token: string
  folder: string
  stdio: { command: string; args: string[]; env: Record<string, string> }
}

async function post(path: string, body?: unknown, signal?: AbortSignal): Promise<Response> {
  const response = await fetch(`/api/mcp/${path}`, { method: 'POST', signal, ...(body !== undefined && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })
  if (!response.ok) {
    const { detail } = (await response.json().catch(() => ({}))) as { detail?: string }
    throw new Error(detail ?? `HTTP ${response.status}`)
  }
  return response
}

function contextOf(call: Call): Context {
  const files = Object.fromEntries(
    Object.entries(call.files).map(([argument, { ticket, name }]): [string, FileArg] => [argument, { name, bytes: async () => (await post(`file/${ticket}`)).arrayBuffer() }]),
  )
  return {
    files,
    async save(file, name) {
      if (!call.upload) throw new Error('This tool writes no files.')
      const response = await fetch(`/api/mcp/export/${call.upload}?name=${encodeURIComponent(name)}`, { method: 'POST', body: file, headers: { 'content-type': 'application/octet-stream' } })
      const { path, detail } = (await response.json()) as { path?: string; detail?: string }
      if (!path) throw new Error(detail ?? `The file was not written (HTTP ${response.status}).`)
      return path
    },
  }
}

export const useAgent = defineStore('agent', () => {
  const page = crypto.randomUUID()
  const enabled = ref(false)
  /** This page answers the agent; another one does; or the engine cannot be reached. */
  const state = ref<'off' | 'connecting' | 'here' | 'elsewhere' | 'lost'>('off')
  const activity = shallowRef<{ client: string; what: string; at: number }>()
  const recent = ref<{ what: string; ok: boolean; at: number }[]>([])
  const now = ref(Date.now())
  const atWork = computed(() => (activity.value && now.value - activity.value.at < BUSY ? activity.value : undefined))
  const connection = shallowRef<Connection>()
  const error = ref('')
  let stopper: AbortController | undefined
  let claim = false
  /** Changes wait for each other, so that two calls never work on the story at once; looking does not wait. */
  let queue: Promise<unknown> = Promise.resolve()

  async function answer(call: Call) {
    const tool = TOOLS.find(({ name }) => name === call.tool)
    activity.value = { client: call.client, what: tool?.fa ?? call.tool, at: Date.now() }
    const work = () => run(call.tool, call.args, contextOf(call))
    const reply = tool?.readOnly ? work() : (queue = queue.then(work, work))
    const { ok, result } = (await reply) as Awaited<ReturnType<typeof run>>
    activity.value = { ...activity.value!, at: (now.value = Date.now()) }
    setTimeout(() => (now.value = Date.now()), BUSY + 100)
    recent.value = [{ what: tool?.title ?? call.tool, ok, at: Date.now() }, ...recent.value].slice(0, 6)
    await post('reply', { page, id: call.id, ok, result })
  }

  async function listen() {
    stopper?.abort()
    const mine = (stopper = new AbortController())
    state.value = 'connecting'
    while (!mine.signal.aborted) {
      try {
        const claiming = claim
        claim = false
        const response = await post('poll', { page, claim: claiming }, mine.signal)
        const { calls, active } = (await response.json()) as { calls: Call[]; active: boolean }
        if (mine.signal.aborted) return
        state.value = active ? 'here' : 'elsewhere'
        for (const call of calls) answer(call).catch((problem: unknown) => console.error(problem))
      } catch (problem) {
        if (mine.signal.aborted) return
        state.value = 'lost'
        console.warn(problem)
        await new Promise((resolve) => setTimeout(resolve, 3000))
      }
    }
  }

  function start() {
    enabled.value = true
    claim = true
    void listen()
  }
  function halt() {
    enabled.value = false
    state.value = 'off'
    activity.value = undefined
    stopper?.abort()
    void post('leave', { page }).catch(() => {})
  }

  function turn(on: boolean) {
    localStorage.setItem(KEY, on ? 'on' : 'off')
    if (on) start()
    else halt()
  }
  /** «همین برگه»: the agent works here from now on. */
  function takeOver() {
    claim = true
    void listen()
  }

  /** Reads the address, the token and the export folder, for the dialog. */
  async function describe() {
    error.value = ''
    try {
      connection.value = (await (await post('info')).json()) as Connection
    } catch (problem) {
      error.value = problem instanceof Error ? problem.message : String(problem)
    }
  }
  async function chooseFolder(folder: string) {
    error.value = ''
    try {
      await post('folder', { folder })
      await describe()
    } catch (problem) {
      error.value = problem instanceof Error ? problem.message : String(problem)
    }
  }

  function connect() {
    if (localStorage.getItem(KEY) === 'on') start()
    // The switch is one for the whole browser; turning it off in one tab turns it off in all.
    window.addEventListener('storage', ({ key, newValue }) => {
      if (key !== KEY) return
      if (newValue !== 'on') halt()
      else if (!enabled.value) {
        enabled.value = true
        void listen()
      }
    })
    window.addEventListener('pagehide', () => enabled.value && navigator.sendBeacon('/api/mcp/leave', JSON.stringify({ page })))
    window.addEventListener('pageshow', ({ persisted }) => persisted && enabled.value && start())
  }

  return { enabled, state, activity, atWork, recent, connection, error, connect, turn, takeOver, describe, chooseFolder }
})
