/** Making the sound of lines, its progress, the takes and their measurements, and pronunciation. */
import { reportLines, traitsOf, unsteady, wholeQuality } from '@/application/qualityReport'
import { clipOf, soundOfTake, takeKey, validTakes } from '@/application/project'
import { BUILT_IN } from '@/application/dictionary'
import { remedy, type Complaint } from '@/domain/production/revision'
import { flaws, OWN_VOICE } from '@/domain/production/take'
import { plainText, type PerformerName } from '@/domain/story/delivery'
import type { Speech } from '@/domain/story/story'
import { misreadWords, timesIn, type Replacement } from '@/domain/text/lexicon'
import { passageAt } from '@/domain/text/passage'
import { guessSounds, inSlashes, isIpa, readIpa } from '@/domain/text/phonemes'
import { LOUDNESS, type Loudness } from '@/application/project'
import { wav } from '@/infrastructure/audio/codec'
import { question } from '../ask'
import { recognizer } from '../services'
import { useDesk } from '../stores/desk'
import { useCasting } from '../stores/casting'
import { usePronunciation } from '../stores/pronunciation'
import { useProduction } from '../stores/production'
import { useSettings } from '../stores/settings'
import { useSound } from '../stores/sound'
import { useSounds } from '../stores/sounds'
import { useStory } from '../stores/story'
import { useStudio } from '../stores/studio'
import { askedOfUser, jobList, lastAnswer, look, openStory, Refusal, running, sameStory, segmentFor, segmentsFor, short, speechOf, waiting, type Context } from './context'
import { showDesk } from './story'

/** The story that lines are made for; the takes go to whatever story is open, so it must stay. */
let making = ''

export function status() {
  const production = useProduction()
  const sounds = useSounds()
  const casting = useCasting()
  const sound = useSound()
  const work = running()
  return {
    idle: !production.running && !sounds.working && !sounds.loading && !casting.busy && !sound.rendering && !work.length,
    production: {
      running: production.running,
      ...(production.running && { done: production.done, total: production.total, loading: production.loading && `${production.loading.what} ${Math.round(production.loading.share * 100)}%`, minutes_left: production.minutesLeft }),
      pieces_without_sound: production.remaining.length,
      ...(production.error && { error: production.error }),
      ...(production.missing && { blocked: production.missing }),
    },
    ...((sounds.working || sounds.loading) && { sounds: sounds.loading || `making ${short(sounds.working)}` }),
    ...(sounds.error && { sounds_error: sounds.error }),
    ...(casting.busy && { voices: casting.busy }),
    ...(casting.error && { voices_error: casting.error }),
    ...(sound.rendering && { export: `${sound.rendering.format} ${Math.round(sound.rendering.share * 100)}%` }),
    jobs: jobList().slice(-5),
    ...(lastAnswer && { user_answered: lastAnswer }),
    ...(waiting() && { waiting_for_user: waiting() }),
  }
}

const pause = () => new Promise((resolve) => setTimeout(resolve, 300))

export const makeTools = {
  async produce({ line_ids, character, mode = 'missing' }: { line_ids?: string[]; character?: string; mode?: 'missing' | 'more' | 'again' }) {
    const story = sameStory()
    const production = useProduction()
    const settings = useSettings()
    if (production.running && making && making !== story.project.id) throw new Refusal('Lines are being made for another story. Wait or stop first.')
    if (production.missing) throw new Refusal(production.paid ? 'There is no ElevenLabs key; only the user can enter it in the page.' : `These have no voice: ${story.silentCharacters.join('، ')}. Use cast_set.`)
    if (character && !story.characters.includes(character)) throw new Refusal(`Nobody is called «${character}».`)
    const chosen = line_ids ? segmentsFor(line_ids) : story.segments.filter(({ speaker }) => !character || speaker === character)
    const missing = new Set(production.remaining.map(({ id }) => id))
    const segments = mode === 'missing' ? chosen.filter(({ id }) => missing.has(id)) : chosen
    if (!segments.length) return { started: 0, note: mode === 'missing' ? 'They all have sound. Use mode "again" or "more".' : 'No line to make.', ...status() }
    if (!production.paid && settings.speechPlace === 'engine') {
      const { state } = await fetch('/api/status').then((response) => response.json() as Promise<{ state: string }>)
      if (state !== 'ready') throw new Refusal('The speech model is not downloaded yet. The user must start the download in the studio page (making any line there offers it).')
    }
    making = story.project.id
    showDesk()
    const start = () => (mode === 'again' ? production.remake(segments) : production.makeSome(() => segments))
    if (production.paid) {
      const made = await askedOfUser('make lines with ElevenLabs', start)
      return { pieces: segments.length, ...status(), job: made.done ? (lastAnswer ?? 'done') : 'see waiting_for_user' }
    }
    void start()
    await pause()
    return { started: segments.length, ...status() }
  },

  async progress({ wait_seconds = 0, stop }: { wait_seconds?: number; stop?: boolean }) {
    if (stop) useProduction().stop()
    const until = Date.now() + wait_seconds * 1000
    const asking = Boolean(question.value)
    do {
      const now = status()
      // Back at once when the work ends, or when the user is asked or has answered.
      if (now.idle || Boolean(question.value) !== asking || Date.now() >= until) break
      await pause()
    } while (true)
    return status()
  },

  quality_report({ line_ids, limit = 12, all }: { line_ids?: string[]; limit?: number; all?: boolean }) {
    const story = openStory()
    look()
    const wanted = line_ids && new Set(segmentsFor(line_ids).map(({ id }) => id))
    const lines = reportLines(story.project, story.chosen).filter((_, i) => !wanted || wanted.has(story.segments[i]!.id))
    const flagged = lines.filter((line) => line.made && line.flags.length).sort((a, b) => b.score - a.score)
    const listed = all || wanted ? lines : flagged
    return {
      pieces: lines.length,
      made: lines.filter(({ made }) => made).length,
      with_problems: flagged.length,
      characters_in_several_pitches: unsteady(lines),
      lines: listed.slice(0, limit).map((line) => ({ ...line, line_ids: line.line_ids.map(short) })),
      ...(listed.length > limit && { more: listed.length - limit }),
      ...(!wanted && { whole: wholeQuality(story.project) }),
      note: 'These are measurements, not a judgement of the acting. The user must listen.',
    }
  },

  async takes({ line_id, action = 'list', seed, complaint, wish }: { line_id: string; action?: string; seed?: number; complaint?: Complaint; wish?: string }) {
    const story = action === 'list' ? openStory() : sameStory()
    const production = useProduction()
    const segment = segmentFor(line_id)
    const takes = () => validTakes(story.project, segment)
    const list = () => ({
      line_ids: segment.lineIds.map(short),
      text: segment.text,
      takes: takes().map((take) => ({
        seed: take.seed,
        ...(story.chosen.get(segment.id)?.seed === take.seed && { in_use: true }),
        ...(story.project.pins[segment.id] === take.seed && { pinned: true }),
        ...(take.voiceId === OWN_VOICE && { recorded_by_user: true }),
        ...traitsOf(take),
        heard: take.heard,
        flaws: Math.round(flaws(take) * 10) / 10,
      })),
    })
    const wanted = () => {
      const found = takes().find((take) => take.seed === seed)
      if (!found) throw new Refusal('There is no take with this seed (takes list).')
      return found
    }
    switch (action) {
      case 'choose':
        await story.pin(segment.id, wanted().seed)
        break
      case 'unpin':
        await story.pin(segment.id, undefined)
        break
      case 'remove':
        await story.dropTake(segment.id, wanted().seed)
        break
      case 'complain': {
        if (!complaint) throw new Refusal('complain needs "complaint".')
        const refused = story.chosen.get(segment.id)
        if (!refused) throw new Refusal('This line has no sound yet (produce).')
        // With another good take at hand nothing is made, so nothing runs.
        if (remedy(complaint, refused, takes())) await production.complain(segment, complaint)
        else {
          if (production.missing) throw new Refusal(production.missing)
          making = story.project.id
          if (production.paid) await askedOfUser('new takes with ElevenLabs', () => production.complain(segment, complaint))
          else {
            void production.complain(segment, complaint)
            await pause()
            return { note: 'No other take is free of this fault, so new ones are being made (progress, then takes list).', ...status() }
          }
        }
        break
      }
      case 'wish': {
        if (!production.paid) throw new Refusal('Only ElevenLabs takes instructions. Change the mood, the text or the clip instead.')
        if (!wish) throw new Refusal('wish needs "wish".')
        await story.wish(segment.id, wish)
        making = story.project.id
        await askedOfUser('act the line again', () => production.again(segment))
        break
      }
    }
    return { ...list(), ...(waiting() && { waiting_for_user: waiting() }) }
  },

  async pronunciation(args: { action: string; word?: string; use?: string; performer?: PerformerName; line_id?: string; occurrence?: number; text?: string; by?: number }, { save }: Context) {
    const story = useStory()
    const words = usePronunciation()
    const { action, use, line_id, occurrence = 0 } = args
    const performer = args.performer ?? story.project.performer
    const need = (name: 'word' | 'use' | 'line_id') => {
      const value = args[name]?.trim()
      if (!value) throw new Refusal(`"${action}" needs "${name}".`)
      return value
    }
    const checked = (spelling: string) => {
      if (spelling.startsWith('/') && !(isIpa(spelling) && readIpa(spelling.slice(1, -1)))) throw new Refusal('This IPA has a sound that Persian does not; see guide "pronunciation".')
      return spelling
    }
    const holding = (word: string) => story.segments.filter((segment) => timesIn(plainText(segment.text), word)).map((segment) => segment.lineIds.map(short))
    switch (action) {
      case 'list':
        return {
          performer,
          own: words.own[performer],
          built_in: BUILT_IN[performer],
          words_of_this_story_known_to_be_misread: [...new Set(story.segments.flatMap((segment) => misreadWords(segment.text).map(({ word }) => word)))],
        }
      case 'guess':
        return { word: need('word'), ipa: inSlashes(guessSounds(need('word'))), note: 'Short vowels are not written in Persian: add æ, e or o where they are missing.' }
      case 'set':
        words.set(performer, need('word'), checked(need('use')))
        return { saved: { [need('word')]: need('use') }, performer, lines_with_the_word: holding(need('word')), next: 'produce those that are made already with mode "again".' }
      case 'remove':
        words.forget(performer, need('word'))
        return { removed: need('word'), performer }
      case 'here': {
        sameStory()
        const line = speechOf(need('line_id'))
        const word = need('word')
        if (occurrence >= timesIn(line.text, word)) throw new Refusal(`«${word}» is not that often in «${line.text}».`)
        const others = (line.said ?? []).filter((spot) => spot.word !== word || spot.nth !== occurrence)
        await story.editEntry<Speech>(line.id, { said: [...others, ...(use ? [{ word, nth: occurrence, use: checked(use) }] : [])] })
        return { line: short(line.id), said: speechOf(line.id).said, next: `produce line_ids ["${short(line.id)}"] with mode "again" if it has sound.` }
      }
      case 'test': {
        const word = need('word')
        const sentence = args.text?.trim() || word
        const tried: Replacement[] = use ? [{ word, use: checked(use) }] : []
        const settings = useSettings()
        if (settings.speechPlace !== 'engine') throw new Refusal('Testing needs the engine as the speech place (settings).')
        const line = line_id ? speechOf(line_id) : undefined
        const heard = await words.say(sentence, tried, line && clipOf(story.project, line.speaker, line.mood))
        await recognizer().prepare(() => {})
        return { file: await save(wav(heard), `تلفظ ${word}.wav`), recogniser_heard: await recognizer().transcribe(heard), note: 'Ask the user to listen; the recogniser misses many mistakes.' }
      }
      default: {
        sameStory()
        const line = speechOf(need('line_id'))
        const word = need('word')
        const by = args.by ?? 1.3
        const segment = segmentFor(line.id)
        const take = story.chosen.get(segment.id)
        if (!take) throw new Refusal('This line has no sound yet (produce).')
        const desk = useDesk()
        const earlier = story.project.entries.filter((entry) => segment.lineIds.includes(entry.id)).slice(0, segment.lineIds.indexOf(line.id)) as Speech[]
        const sentence = plainText(segment.text)
        const nth = timesIn(plainText(earlier.map(({ text }) => text).join(' ')), word) + occurrence
        const passage = passageAt(sentence, word, nth)
        if (!passage) throw new Refusal(`«${word}» is not there.`)
        const paces = story.project.edits[segment.id]?.paces ?? []
        const before = paces.find((pace) => pace.take === takeKey(take) && pace.words === word && pace.nth === nth)
        const place = before ? ([before.from, before.to] as const) : await words.locate(passage, take.audio)
        if (!place) throw new Refusal(words.error || 'The word was not found in the sound.')
        desk.choose(line.id)
        const others = paces.filter((pace) => pace !== before)
        await useStudio().edit(segment.id, { paces: by === 1 ? others : [...others, { take: takeKey(take), words: word, nth, from: place[0], to: place[1], by }] })
        return { word, by, seconds_of_the_line: Number((soundOfTake(story.project, segment.id, take).length / 24_000).toFixed(2)) }
      }
    }
  },

  async settings(args: { performer?: PerformerName; care?: 'quick' | 'careful'; speech_place?: 'engine' | 'browser'; sound_maker?: 'computer' | 'fal' | 'elevenlabs'; loudness?: Loudness; author?: string; studio_polish?: boolean }) {
    const story = useStory()
    const settings = useSettings()
    const { performer, care, speech_place, sound_maker, loudness, author, studio_polish } = args
    if (useProduction().running && (performer || speech_place)) throw new Refusal('Lines are being made; change this afterwards.')
    if (care) settings.care = care
    if (speech_place) {
      if (speech_place === 'engine' && !settings.engineFound) throw new Refusal('There is no engine.')
      settings.speechPlace = speech_place
    }
    if (sound_maker) settings.soundMaker = sound_maker
    if (performer || loudness || author !== undefined || studio_polish !== undefined) {
      const open = sameStory()
      await open.asOne(() => {
        if (performer) void open.performBy(performer)
        const finish = { ...open.project.finish, ...(loudness && { loudness }), ...(author !== undefined && { author }), ...(studio_polish !== undefined && { raw: !studio_polish }) }
        if (loudness || author !== undefined || studio_polish !== undefined) void open.change({ finish })
      })
    }
    const { finish } = story.project
    return {
      performer: story.project.performer,
      care: settings.care,
      speech_place: settings.speechPlace,
      sound_maker: settings.soundMaker,
      loudness: finish.loudness,
      target_lufs: LOUDNESS[finish.loudness] ?? null,
      author: finish.author,
      studio_polish: !finish.raw,
      keys_entered_by_the_user: { elevenlabs: Boolean(settings.elevenLabsKey.trim()), fal: Boolean(settings.falKey.trim()) },
    }
  },
}

