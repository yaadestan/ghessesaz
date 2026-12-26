import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { makeSounds, soundsToMake, type SoundJob } from '@/application/makeSounds'
import type { SoundGenerator, SoundRequest } from '@/application/ports'
import type { Project } from '@/application/project'
import { CREDITS_A_SECOND, FAL_CENTS, MAKER_TAGS, MUSIC_DOLLARS } from '@/domain/library/soundMakers'
import { confirmed } from '../ask'
import { fa } from '../digits'
import { engineSounds, soundGenerator } from '../services'
import { useLibrary } from './library'
import { useSettings } from './settings'
import { useStory } from './story'

/** Making sounds and music from descriptions, by the maker that the user chose. The price or the download comes first. */
export const useSounds = defineStore('sounds', () => {
  const settings = useSettings()
  const story = useStory()
  const library = useLibrary()
  /** The id of the job that is being made. */
  const working = ref('')
  /** How far the download of the model is, in words. */
  const loading = ref('')
  const error = ref('')
  const waiting = computed(() => soundsToMake(story.project))

  function priceOf(requests: readonly SoundRequest[]): string {
    if (settings.soundMaker === 'computer') return 'رایگان و بدون اینترنت، روی همین کامپیوتر.'
    if (settings.soundMaker === 'fal') return `حدود ${fa(Math.ceil(requests.length * FAL_CENTS))} سنت از اعتبار fal.ai تو کم می‌شود.`
    const credits = requests.filter(({ kind }) => kind !== 'music').reduce((sum, { seconds }) => sum + seconds * CREDITS_A_SECOND, 0)
    const music = requests.filter(({ kind }) => kind === 'music').reduce((sum, { seconds }) => sum + seconds, 0)
    const cents = Math.max(1, Math.round((music / 60) * MUSIC_DOLLARS * 100))
    return [credits && `حدود ${fa(Math.round(credits))} واحد از اعتبار ElevenLabs تو کم می‌شود.`, music && `آهنگ از اعتبار ElevenLabs کم می‌کند، حدود ${fa(cents)} سنت (به پلنت بستگی دارد).`].filter(Boolean).join(' ')
  }

  /** The chosen maker, ready to work; nothing when the user does not want its download. */
  async function readyGenerator(requests: readonly SoundRequest[]): Promise<SoundGenerator | undefined> {
    if (settings.soundMaker !== 'computer') return soundGenerator(settings.soundMaker, settings.soundMaker === 'fal' ? settings.falKey : settings.elevenLabsKey)
    const kinds = requests.map(({ kind }) => kind)
    if (await engineSounds.isReady(kinds)) return engineSounds
    const wanted = await confirmed(
      'مدل صدا دانلود شود؟',
      'دانلود کن',
      'Stable Audio 3 Small بار اول حدود ۱٫۲ گیگابایت دانلود می‌شود و بعد بدون اینترنت کار می‌کند. افکت و آهنگ دو مدل دارند؛ دومی حدود ۵۴۰ مگابایت دیگر است. استفاده از آن با مجوز Stability AI Community رایگان است؛ برای کار تجاری باید در سایت Stability AI ثبت‌نام کنی، و کسب‌وکار با درآمد سالانهٔ بیش از یک میلیون دلار مجوز جدا می‌خواهد.',
    )
    if (!wanted) return
    try {
      await engineSounds.prepare(kinds, (_, words) => (loading.value = `دانلود مدل: ${words}`))
    } finally {
      loading.value = ''
    }
    return engineSounds
  }

  /** The same description was made before, for any story. */
  const knownOf = (jobs: readonly SoundJob[]) => jobs.filter(({ request }) => library.assets.some(({ prompt }) => prompt === request.prompt))
  const archived = new WeakSet<Float32Array>()
  /** Into the story, and into the library for the next ones: also a sound that is replaced later was paid for. */
  async function keep({ id, name, score, request }: SoundJob, sound: Float32Array<ArrayBuffer>, project: Project) {
    if (score) await story.setMusic(score, { name, sound, gain: 0 }, undefined, project)
    else await story.setCueSound(id, sound, undefined, project)
    if (archived.has(sound)) return
    archived.add(sound)
    await library.archive(sound, { name: name || request.prompt.slice(0, 60), kind: request.kind, tags: [MAKER_TAGS[settings.soundMaker]], prompt: request.prompt })
  }

  async function make(jobs: readonly SoundJob[]) {
    if (working.value || loading.value) return
    error.value = ''
    const { project } = story
    try {
      await library.open()
      const known = knownOf(jobs)
      const reminder = known.length ? ` ${jobs.length === 1 ? 'این را' : `${fa(known.length)} تا از این‌ها را`} قبلاً ساخته‌ای و در کتابخانه هست؛ از آن‌جا رایگان است.` : ''
      // One free sound needs no question.
      if (!(settings.soundMaker === 'computer' && jobs.length === 1) && !(await confirmed(jobs.length === 1 ? `«${jobs[0]!.name || 'صدا'}» ساخته شود؟` : `${fa(jobs.length)} صدا ساخته شود؟`, 'بساز', priceOf(jobs.map(({ request }) => request)) + reminder))) return
      const generator = await readyGenerator(jobs.map(({ request }) => request))
      if (generator) await makeSounds(generator, jobs, ({ id }) => (working.value = id), (job, sound) => keep(job, sound, project))
    } catch (problem) {
      error.value = problem instanceof Error ? problem.message : String(problem)
    } finally {
      working.value = ''
    }
  }

  return { waiting, working, loading, error, priceOf, readyGenerator, make }
})
