import { defineStore, storeToRefs } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { backingOf, boardOf, clipsOf, LOUDNESS, workOut } from '@/application/project'
import { readAlongPage } from '@/application/readAlong'
import { RATE } from '@/domain/audio/signal'
import { NARRATOR } from '@/domain/story/story'
import { captionsOf } from '@/domain/production/captions'
import { chaptersOf } from '@/domain/production/chapters'
import { saidLines } from '@/domain/production/lines'
import { subtitles } from '@/domain/production/subtitles'
import { leadOf, lengthOf, NO_BACKING, type Backing, type Clip } from '@/domain/production/timeline'
import { render } from '@/infrastructure/audio/render'
import { storyVideo, type Shape } from '@/infrastructure/video/storyVideo'
import { pack } from '@/infrastructure/storage/backupFile'
import { inkOf } from '../colours'
import { download } from '../download'
import { drawnCover } from '../finish/cover'
import { STORY, usePlayer } from '../player'
import { usePronunciation } from './pronunciation'
import { useStory } from './story'

const PATIENCE = 40 // ms of work without a rest

/** The sound of the story: its clips in time, those that are still to be made too, playing it, and its files. */
export const useSound = defineStore('sound', () => {
  const story = useStory()
  const pronunciation = usePronunciation()
  const { playing, time, level, playStory, stop } = usePlayer()
  const { project, chosen } = storeToRefs(story)

  const clips = shallowRef<readonly Clip[]>([])
  const backing = shallowRef<Backing>(NO_BACKING)
  const at = ref(0)
  const length = computed(() => lengthOf(clips.value, backing.value) / RATE)
  const lead = computed(() => leadOf(backing.value))
  const isPlaying = computed(() => playing.value === STORY)
  const startOf = (clip: Clip) => clip.start / RATE + lead.value

  const isSilent = computed(() => clips.value.every(({ planned }) => planned))
  /** What has no sound yet is passed over: the time where the next sound starts, or nothing when there is none. */
  function heardFrom(time: number): number | undefined {
    const running = (clip: Clip) => startOf(clip) + clip.sound.length / RATE > time
    if (!clips.value.find(running)?.planned) return time
    const next = clips.value.find((clip) => !clip.planned && running(clip))
    return next && Math.max(time, startOf(next))
  }
  function playFrom(from: number) {
    const start = heardFrom(from >= length.value - 0.05 ? 0 : from) ?? heardFrom(0)
    return isSilent.value || start === undefined ? undefined : playStory(clips.value, backing.value, start)
  }
  /** A stretch of the story that is played again and again; also what was marked to be taken out. */
  const loop = shallowRef<{ from: number; to: number }>()
  const inLoop = (now: number) => !loop.value || (now >= loop.value.from - 0.01 && now < loop.value.to - 0.02)
  const toggle = () => (isPlaying.value ? stop() : playFrom(inLoop(at.value) ? at.value : loop.value!.from))
  /** Marks a stretch and plays it; the same one again takes the mark away. */
  function repeat(stretch: { from: number; to: number }) {
    const same = loop.value && Math.abs(loop.value.from - stretch.from) < 0.01 && Math.abs(loop.value.to - stretch.to) < 0.01
    loop.value = same ? undefined : stretch
    if (!same) void playFrom(stretch.from)
  }
  function goTo(to: number) {
    at.value = Math.max(0, Math.min(length.value, to))
    if (isPlaying.value) void playFrom(at.value)
  }
  watch(time, (now) => {
    if (!isPlaying.value) return
    at.value = Math.min(now, length.value)
    if (loop.value && now >= loop.value.to) return void playFrom(loop.value.from)
    const heard = heardFrom(now)
    if (heard === undefined) stop()
    else if (heard > now) void playFrom(heard)
  })
  watch(() => project.value.id, () => (stop(), (at.value = 0), (loop.value = undefined)))
  /** The sounds are being worked out after a change; until then the earlier ones are heard. */
  const preparing = ref(false)
  let latest = 0
  watch(
    () => [project.value.id, project.value.entries, chosen.value, project.value.edits, project.value.rests, project.value.tracks, project.value.intro, project.value.music, project.value.outro, project.value.cueSounds],
    async () => {
      const mine = ++latest
      // Effects on hundreds of lines take seconds; the page must not stand still. What is known already takes no time, and then nothing waits.
      let since = performance.now()
      for (const _ of workOut(story.project, chosen.value)) {
        if (performance.now() - since < PATIENCE) continue
        preparing.value = true
        await new Promise((resolve) => setTimeout(resolve))
        if (mine !== latest) return
        since = performance.now()
      }
      preparing.value = false
      clips.value = boardOf(story.project, chosen.value)
      backing.value = backingOf(story.project, clips.value)
      // A change is heard at once, from the same place.
      at.value = Math.min(at.value, length.value)
      if (isPlaying.value) void playFrom(at.value)
    },
    { immediate: true },
  )

  // Files
  const fileName = computed(() => story.project.title.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'story')
  const rendering = ref<{ format: keyof typeof ENDINGS; share: number }>()
  const error = ref('')
  const ENDINGS = { mp3: '.mp3', m4b: '.m4b', wav: '.wav', parts: '.zip', page: '.html', video: '.mp4' } as const
  const asAddress = (file: Blob) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
  /** The dialog with the name, the cover and the loudness of the file is open. */
  const finishing = ref(false)
  const chapters = computed(() => chaptersOf(clips.value, backing.value, project.value.edits, length.value, project.value.title))
  /** The page is one file with the sound and the text that goes along; the video shows the words while they are said. */
  async function fileOf(format: keyof typeof ENDINGS, shape: Shape = 'tall'): Promise<Blob> {
    const finished = clipsOf(story.project)
    const under = backingOf(story.project, finished)
    const { title, edits, finish: { author, cover, loudness } } = story.project
    const lines = saidLines(finished, under)
    const chapters = chaptersOf(finished, under, edits, lengthOf(finished, under) / RATE, title)
    const tags = { title, author, cover, chapters, text: lines.map(({ speaker, text }) => `${speaker}: ${text}`).join('\n') }
    const file = await render(format === 'page' ? 'mp3' : format === 'video' ? 'wav' : format, finished, under, { loudness: LOUDNESS[loudness], tags }, (share) => (rendering.value = { format, share }))
    if (format === 'page') return new Blob([readAlongPage({ title, author, cover, chapters, lines, sound: await asAddress(file) })], { type: 'text/html' })
    if (format === 'video') return storyVideo({ shape, title, cover: cover ?? (await drawnCover(title, author)), sound: file, captions: captionsOf(lines), colourOf: (speaker) => (speaker === NARRATOR ? '#e0500a' : inkOf(speaker, story.characters)) }, (share) => (rendering.value = { format, share }))
    return file
  }
  /** The file of the story, for whoever saves it: the user's download or an agent's export folder. */
  async function fileFor(format: keyof typeof ENDINGS, shape: Shape = 'tall'): Promise<Blob | undefined> {
    if (rendering.value) return
    rendering.value = { format, share: 0 }
    error.value = ''
    try {
      return await fileOf(format, shape)
    } catch (problem) {
      error.value = problem instanceof Error ? problem.message : String(problem)
    } finally {
      rendering.value = undefined
    }
  }
  async function save(format: keyof typeof ENDINGS, shape: Shape = 'tall') {
    const file = await fileFor(format, shape)
    if (file) download(file, fileName.value + ENDINGS[format])
  }
  const subtitlesFile = () => new Blob([subtitles(clipsOf(story.project), backing.value)], { type: 'text/plain' })
  const backupFile = () => pack(story.project, pronunciation.own)
  const saveSubtitles = () => download(subtitlesFile(), `${fileName.value}.srt`)
  const saveBackup = () => download(backupFile(), `${fileName.value}.ghessesaz`)

  return { clips, backing, preparing, isSilent, at, length, lead, level, isPlaying, loop, repeat, startOf, playFrom, toggle, goTo, rendering, error, finishing, chapters, fileName, fileFor, subtitlesFile, backupFile, save, saveSubtitles, saveBackup }
})
