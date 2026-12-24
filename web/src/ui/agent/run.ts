/** Runs one tool call in the page. The arguments are checked against the catalog first. */
import { useStory } from '../stores/story'
import { TOOLS } from './catalog'
import { castTools } from './cast'
import { jobList, Refusal, waiting, type Context } from './context'
import { elsewhereTools } from './elsewhere'
import { mixTools } from './mix'
import { makeTools, status } from './make'
import { problemsWith } from './schema'
import { storyTools } from './story'
import { useProduction } from '../stores/production'
import { useSettings } from '../stores/settings'

export const HANDLERS: Record<string, (args: any, context: Context) => unknown> = {
  ...storyTools,
  ...castTools,
  ...makeTools,
  ...mixTools,
  ...elsewhereTools,
  /** The page's part of studio_status; the engine adds what it knows. */
  studio_status() {
    const story = useStory()
    const settings = useSettings()
    const work = status()
    return {
      open_story: story.project.entries.length ? { story_id: story.project.id, title: story.project.title, pieces: story.segments.length, without_sound: useProduction().remaining.length } : null,
      speech: settings.speechPlace,
      performer: story.project.performer,
      keys_entered_by_the_user: { elevenlabs: Boolean(settings.elevenLabsKey.trim()), fal: Boolean(settings.falKey.trim()) },
      idle: work.idle,
      ...(!work.idle && { running: jobList().filter(({ done }) => !done).map(({ what }) => what) }),
      ...(waiting() && { waiting_for_user: waiting() }),
    }
  },
}

export async function run(name: string, args: unknown, context: Context): Promise<{ ok: boolean; result: unknown }> {
  const tool = TOOLS.find((known) => known.name === name)
  const handler = Object.hasOwn(HANDLERS, name) ? HANDLERS[name] : undefined
  if (!tool || !handler) return { ok: false, result: `The page does not know the tool "${name}". The page and the program may be of different versions: ask the user to reload the page.` }
  const problems = problemsWith(args, tool.inputSchema)
  if (problems.length) return { ok: false, result: `Wrong arguments: ${problems.join('; ')}.` }
  try {
    return { ok: true, result: await handler(args, context) }
  } catch (problem) {
    if (!(problem instanceof Refusal)) console.error(problem)
    return { ok: false, result: problem instanceof Error ? problem.message : String(problem) }
  }
}
