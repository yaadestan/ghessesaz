/** The story in time: listening files, sounds and music, the timeline and the exports. */
import { describedSounds, jobOf, type SoundJob } from '@/application/makeSounds'
import { backingOf, boardOf, clipsOf, creditsText, LOUDNESS, madeSound, takeKey } from '@/application/project'
import { RATE, seconds } from '@/domain/audio/signal'
import type { Kind } from '@/domain/library/asset'
import { searchAssets } from '@/domain/library/search'
import { chaptersOf } from '@/domain/production/chapters'
import { BACKGROUND, leadOf, lengthOf, NO_BACKING, SCENE, SCORE, SCORES, type Clip, type Edit, type Score, type Track } from '@/domain/production/timeline'
import type { RestStyle } from '@/domain/prosody/style'
import type { Ambience, Cue } from '@/domain/story/story'
import { decode } from '@/infrastructure/audio/codec'
import { render } from '@/infrastructure/audio/render'
import type { Shape } from '@/infrastructure/video/storyVideo'
import { useDesk } from '../stores/desk'
import { useLibrary } from '../stores/library'
import { useSettings } from '../stores/settings'
import { useSound } from '../stores/sound'
import { useSounds } from '../stores/sounds'
import { useStory } from '../stores/story'
import { useStudio } from '../stores/studio'
import { askedOfUser, entryOf, job, lastAnswer, look, openStory, Refusal, sameStory, segmentFor, segmentsFor, settle, short, waiting, type Context } from './context'
import { effectsOf } from './cast'
import { showDesk } from './story'

import type { Credit } from '@/domain/library/asset'
import type { Samples } from '@/domain/audio/signal'

const round = (x: number) => Math.round(x * 100) / 100
const cleanName = (name: string) => name.replace(/[\\/:*?"<>|]/g, ' ').trim()
const isScore = (target: string): target is Score => (SCORES as readonly string[]).includes(target)

/** The id of a line or sound as the timeline knows it: a segment's, or that of a sound. */
function clipId(id: string): string {
  const entry = entryOf(id)
  return entry.kind === 'speech' ? segmentFor(entry.id).id : entry.id
}

const EXTENSION = { mp3: 'mp3', wav: 'wav', page: 'html', video: 'mp4', parts: 'zip', subtitles: 'srt', backup: 'ghessesaz', credits: 'txt' } as const

/** Waits a little; a long file comes later, through progress. */
async function filed(what: string, work: () => Promise<string>) {
  const made = await settle(job(what, async () => ({ file: await work() })), 40)
  if (made.error) throw new Refusal(made.error)
  return made.done ? made.result : { running: what, next: 'Call progress; the job\'s result has the file path.' }
}

function trackName(name: string) {
  const known: Record<string, string> = { sounds: SCENE, music: SCORE, backgrounds: BACKGROUND }
  if (known[name]) return known[name]
  if (!useStory().characters.includes(name)) throw new Refusal(`No track «${name}»: a character, "sounds", "music" or "backgrounds".`)
  return name
}

/** `sound` and `credit` are for add_sound, which has read the file already. */
type Named = { library_id?: string; path?: string; name?: string; sound?: Samples; credit?: Credit }

async function soundFrom(args: Named, { files }: Context): Promise<{ sound: Samples; name: string; credit?: Credit }> {
  if (args.path) {
    let { sound } = args
    sound ??= await decode(await files.path!.bytes()).catch((): never => {
      throw new Refusal('The file could not be read as audio.')
    })
    return { sound, name: args.name ?? args.credit?.title ?? files.path!.name.replace(/\.[^.]*$/u, ''), credit: args.credit }
  }
  const library = useLibrary()
  await library.open()
  const asset = library.assets.find(({ id }) => id === args.library_id)
  if (!asset) throw new Refusal(`No library sound "${args.library_id}" (sounds search).`)
  return { sound: await library.soundOf(asset), name: args.name ?? asset.name, credit: asset.credit }
}

export const mixTools = {
  async listen({ line_ids, from_id, to_id, format = 'mp3', name }: { line_ids?: string[]; from_id?: string; to_id?: string; format?: 'mp3' | 'wav'; name?: string }, { save }: Context) {
    const story = openStory()
    look()
    const { project } = story
    let clips: Clip[] = clipsOf(project)
    if (!clips.length) throw new Refusal('Nothing has a sound yet (produce).')
    const whole = !line_ids && !from_id && !to_id
    if (line_ids) {
      const wanted = new Set(line_ids.map(clipId))
      clips = clips.filter(({ id }) => wanted.has(id))
      // What was chosen comes one after the other, with the usual breath.
      let end = 0
      clips = clips.map((clip, i) => {
        const start = end + (i ? Math.round(Math.min(clip.gap, 0.6) * RATE) : 0)
        end = start + clip.sound.length
        return { ...clip, start }
      })
    } else if (!whole) {
      const order = boardOf(project).map(({ id }) => id)
      const from = from_id ? order.indexOf(clipId(from_id)) : 0
      const to = to_id ? order.indexOf(clipId(to_id)) : order.length - 1
      const range = new Set(order.slice(from, to + 1))
      clips = clips.filter(({ id }) => range.has(id))
      const first = clips[0]?.start ?? 0
      clips = clips.map((clip) => ({ ...clip, start: clip.start - first }))
    }
    if (!clips.length) throw new Refusal('These have no sound yet (produce).')
    const backing = whole ? backingOf(project, clips) : NO_BACKING
    const file = `${cleanName(name ?? `${project.title} ${whole ? 'کامل' : 'تکه'}`)}.${format}`
    return filed(`listening file ${file}`, async () => save(await render(format, clips, backing, { loudness: LOUDNESS[project.finish.loudness], tags: { title: project.title, author: project.finish.author, chapters: [], text: '' } }), file))
  },

  async sounds(args: { action: string; target?: string; targets?: string[]; library_id?: string; path?: string; prompt?: string; name?: string; seconds?: number; gain_db?: number; query?: string; kind?: Kind; sound?: Samples; credit?: Credit }, context: Context) {
    const { action, target, prompt, name, gain_db, kind } = args
    if (action === 'search') {
      const library = useLibrary()
      await library.open()
      const found = searchAssets(library.assets, args.query ?? '', { ...(kind && { kind }) }, 'used')
      return { found: found.length, sounds: found.slice(0, 25).map(({ id, name, kind, tags, seconds }) => ({ library_id: id, name, kind, seconds: round(seconds), tags })) }
    }
    if (action === 'keep') {
      if (!args.path) throw new Refusal('keep needs "path".')
      const { sound, name: called } = await soundFrom(args, context)
      const asset = await useLibrary().keep(sound, { name: called, ...(kind && { kind }) })
      return { kept: { library_id: asset.id, name: asset.name, kind: asset.kind, seconds: round(asset.seconds) } }
    }
    const story = action === 'list' ? openStory() : sameStory()
    const settings = useSettings()
    const sounds = useSounds()
    const described = () =>
      describedSounds(story.project).map(({ id, name, score, request, made }) => ({
        target: score ?? short(id),
        kind: request.kind,
        name,
        prompt: request.prompt || undefined,
        ...(made ? { made: true, seconds: round(seconds(made)) } : { made: false, seconds: request.seconds }),
        ...(score && story.project[score] && { gain_db: story.project[score]!.gain }),
      }))
    if (action === 'list') {
      look()
      return { sounds: described(), maker: settings.soundMaker, maker_ready: settings.canMakeSounds, ...(sounds.waiting.length && { price_of_making_the_missing: sounds.priceOf(sounds.waiting.map(({ request }) => request)) }) }
    }
    showDesk()
    if (action === 'make') {
      const all: SoundJob[] = describedSounds(story.project).flatMap(({ made, ...job }) => (job.request.prompt && (args.targets?.length || !made) ? [job] : []))
      const wanted = args.targets?.map((id) => (isScore(id) ? id : entryOf(id).id))
      const jobs = all.filter(({ id }) => !wanted || wanted.includes(id))
      if (!jobs.length) throw new Refusal('Nothing to make: describe sounds first (sounds set with prompt, or "*", "&" and "%" lines in the script).')
      if (!settings.canMakeSounds) throw new Refusal(`The sound maker "${settings.soundMaker}" is not ready (the user enters keys in the page); or choose another in settings, or use library sounds.`)
      const made = await askedOfUser('make sounds', async () => {
        await sounds.make(jobs)
        if (sounds.error) throw new Error(sounds.error)
        return lastAnswer === 'declined' ? 'declined by the user' : 'made'
      })
      if (made.error) throw new Refusal(made.error)
      return { asked_for: jobs.length, ...(made.done ? { result: made.result } : { running: true }), ...(waiting() && { waiting_for_user: waiting() }), sounds: described() }
    }
    if (!target) throw new Refusal(`"${action}" needs "target": a sound line id, "intro", "music" or "outro".`)
    const score = isScore(target) ? target : undefined
    const entry = score ? undefined : entryOf(target)
    if (entry && entry.kind !== 'cue' && entry.kind !== 'ambience') throw new Refusal('The target is not a sound, a background or a place of music.')
    const sounding = entry as Cue | Ambience | undefined
    if (action === 'remove') {
      if (score) await story.setMusic(score, undefined)
      else {
        const { [sounding!.id]: _, ...others } = story.project.cueSounds
        await story.change({ cueSounds: others })
      }
      return { removed: target, sounds: described() }
    }
    if (args.path || args.library_id) {
      const found = await soundFrom(args, context)
      if (score) await story.setMusic(score, { name: found.name, sound: found.sound, gain: gain_db ?? story.project[score]?.gain ?? 0 }, found.credit)
      else
        story.asOne(() => {
          void story.setCueSound(sounding!.id, found.sound, found.credit)
          void story.editEntry<Cue | Ambience>(sounding!.id, { label: name ?? (sounding!.label || found.name), ...(sounding!.kind === 'cue' && { seconds: args.seconds ?? Math.min(30, Number(seconds(found.sound).toFixed(1))) }) })
        })
    } else if (prompt !== undefined || name !== undefined || args.seconds !== undefined || gain_db !== undefined) {
      if (score) {
        const note = story.project.notes.music[score]
        if (prompt !== undefined || name !== undefined || args.seconds !== undefined) {
          await story.change({ notes: { ...story.project.notes, music: { ...story.project.notes.music, [score]: { name: name ?? note?.name ?? target, prompt: prompt ?? note?.prompt ?? '', seconds: args.seconds ?? note?.seconds ?? (score === 'music' ? 60 : 12) } } } })
        }
        if (gain_db !== undefined) {
          if (!story.project[score]) throw new Refusal('There is no music there yet; set or make it first.')
          await useStudio().musicGain(score, gain_db)
        }
      } else await story.editEntry<Cue | Ambience>(sounding!.id, { ...(prompt !== undefined && { prompt }), ...(name !== undefined && { label: name }), ...(args.seconds !== undefined && sounding!.kind === 'cue' && { seconds: args.seconds }) })
    } else throw new Refusal('set needs library_id, path, or a description (prompt, name, seconds, gain_db).')
    return { sounds: described(), ...(sounding && { job: jobOf(story.project.entries.find(({ id }) => id === sounding.id) as Cue).request }) }
  },

  timeline_read({ offset = 0, limit = 60 }: { offset?: number; limit?: number }) {
    const story = openStory()
    look()
    const { project } = story
    const clips = boardOf(project)
    const backing = backingOf(project, clips)
    const lead = leadOf(backing)
    const length = lengthOf(clips, backing) / RATE
    const { edits } = project
    return {
      seconds: round(length),
      clips_total: clips.length,
      ...(offset + limit < clips.length && { next_offset: offset + limit }),
      clips: clips.slice(offset, offset + limit).map((clip) => {
        const edit = edits[clip.id] ?? {}
        return {
          line_id: short(clip.id.split('|')[0]!),
          speaker: clip.speaker,
          label: clip.label.slice(0, 40),
          start: round(clip.start / RATE + lead),
          seconds: round(clip.sound.length / RATE),
          gap: round(clip.gap),
          ...(clip.planned ? { no_sound_yet: true } : clip.muted && { muted: true }),
          ...(edit.gain && { gain_db: edit.gain }),
          ...(edit.cut && { cut: edit.cut }),
          ...(edit.fade && { fade: edit.fade }),
          ...(edit.speed && edit.speed !== 1 && { speed: edit.speed }),
          ...(edit.chapter && { chapter: edit.chapter }),
          ...(edit.effects && { effects: edit.effects }),
          ...(edit.curve?.length && { curve_points: edit.curve.length }),
          ...(edit.splices?.length && { splices: edit.splices.length }),
          ...(edit.paces?.length && { drawn_out_words: edit.paces.map(({ words }) => words) }),
        }
      }),
      tracks: Object.fromEntries(Object.entries(project.tracks).map(([name, track]) => [name === SCENE ? 'sounds' : name === SCORE ? 'music' : name === BACKGROUND ? 'backgrounds' : name, track])),
      music: SCORES.flatMap((score) => (project[score] ? [{ place: score, name: project[score]!.name, seconds: round(seconds(project[score]!.sound)), gain_db: project[score]!.gain }] : [])),
      chapters: chaptersOf(clips, backing, edits, length, project.title).map(({ title, from, to }) => ({ title, from: round(from), to: round(to) })),
    }
  },

  timeline_edit({ clips = [], tracks = [], rests }: { clips?: Record<string, any>[]; tracks?: Record<string, any>[]; rests?: RestStyle }) {
    const story = sameStory()
    const studio = useStudio()
    if (!clips.length && !tracks.length && !rests) throw new Refusal('Give "clips", "tracks" or "rests".')
    // Everything is looked up before anything changes.
    const changes = clips.map((wanted) => ({ wanted, id: clipId(wanted.line_id) }))
    const named = tracks.map((wanted) => ({ wanted, name: trackName(wanted.track) }))
    story.asOne(() => {
      if (rests) void story.change({ rests })
      for (const { wanted, id } of changes) {
        const before: Edit = story.project.edits[id] ?? {}
        const edit: Edit = wanted.reset ? { paces: before.paces, rests: before.rests, chapter: before.chapter } : { ...before }
        const set = <K extends keyof Edit>(key: K, value: Edit[K]) => void (edit[key] = value)
        if (wanted.gap_seconds !== undefined) set('gap', wanted.gap_seconds)
        if (wanted.gain_db !== undefined) set('gain', wanted.gain_db)
        if (wanted.muted !== undefined) set('muted', wanted.muted)
        if (wanted.cut_start !== undefined || wanted.cut_end !== undefined) set('cut', [wanted.cut_start ?? edit.cut?.[0] ?? 0, wanted.cut_end ?? edit.cut?.[1] ?? 0])
        if (wanted.fade_in !== undefined || wanted.fade_out !== undefined) set('fade', [wanted.fade_in ?? edit.fade?.[0] ?? 0, wanted.fade_out ?? edit.fade?.[1] ?? 0])
        if (wanted.speed !== undefined) set('speed', wanted.speed)
        if (wanted.rests !== undefined) set('rests', wanted.rests === 'story' ? undefined : wanted.rests)
        if (wanted.chapter !== undefined) set('chapter', wanted.chapter || undefined)
        if (wanted.effects) set('effects', effectsOf(wanted.effects))
        if (wanted.curve || wanted.splices) {
          const made = madeSound(story.project, id, story.chosen.get(id))
          if (!made) throw new Refusal(`"${wanted.line_id}" has no sound yet, so nothing inside it can be changed.`)
          const take = story.chosen.has(id) ? takeKey(story.chosen.get(id)!) : made.key
          if (wanted.curve) set('curve', wanted.curve.map((point: { at: number; gain_db: number }) => ({ take, at: point.at, gain: point.gain_db })))
          if (wanted.splices) set('splices', wanted.splices.map((part: { from: number; to: number; silence: number }) => ({ take, ...part })))
        }
        void story.change({ edits: { ...story.project.edits, [id]: edit } })
      }
      for (const { wanted, name } of named) {
        const character = story.characters.includes(name)
        if (!character && (wanted.speed !== undefined || wanted.steady !== undefined)) throw new Refusal('Speed and steady belong to a character.')
        if (name !== SCORE && wanted.rises !== undefined) throw new Refusal('"rises" belongs to the music track.')
        const track: Track = {
          ...(wanted.gain_db !== undefined && { gain: wanted.gain_db }),
          ...(wanted.muted !== undefined && { muted: wanted.muted }),
          ...(wanted.solo !== undefined && { solo: wanted.solo }),
          ...(wanted.effects && { effects: effectsOf(wanted.effects) }),
          ...(wanted.steady !== undefined && { steady: wanted.steady }),
          ...(wanted.rises !== undefined && { rises: wanted.rises }),
        }
        if (Object.keys(track).length) void studio.setTrack(name, track)
        if (wanted.speed !== undefined) void studio.setSpeed(name, wanted.speed)
      }
    })
    showDesk()
    const first = changes[0]
    if (first) useDesk().choose(first.id.split('|')[0])
    const length = lengthOf(boardOf(story.project), backingOf(story.project, boardOf(story.project))) / RATE
    return { changed: { clips: changes.length, tracks: named.length }, story_seconds: round(length), ...(changes.length && { pieces: segmentsFor(changes.filter(({ wanted }) => entryOf(wanted.line_id).kind === 'speech').map(({ wanted }) => wanted.line_id)).length }) }
  },

  async export({ format, name, shape = 'tall' }: { format: keyof typeof EXTENSION; name?: string; shape?: Shape }, { save }: Context) {
    const story = openStory()
    look()
    const sound = useSound()
    const { project } = story
    const file = `${cleanName(name || sound.fileName)}.${EXTENSION[format]}`
    if (!['backup', 'credits'].includes(format) && !clipsOf(project).length) throw new Refusal('Nothing has a sound yet (produce).')
    const made = async (): Promise<Blob> => {
      if (format === 'backup') return sound.backupFile()
      if (format === 'subtitles') return sound.subtitlesFile()
      if (format === 'credits') return new Blob([creditsText(project)], { type: 'text/plain' })
      const blob = await sound.fileFor(format, shape)
      if (!blob) throw new Error(sound.error || 'Another file is being made; try again after it.')
      return blob
    }
    const missing = story.segments.length - story.chosen.size
    const result = await filed(`export ${file}`, async () => save(await made(), file))
    return { ...(result as object), ...(missing > 0 && format !== 'backup' && { warning: `${missing} pieces have no sound and are not in the file.` }) }
  },
}
