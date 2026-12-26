import {
  ArrowDown, ArrowUp, AudioLines, AudioWaveform, Bookmark, Clipboard, ClipboardPaste, Copy, CopyPlus, Download, Eraser, FileAudio, Gauge, Hammer, Headphones, LibraryBig, ListMusic, Megaphone, MessageSquarePlus, MessagesSquare, Mic, Music, PencilLine, Play,
  RefreshCw, Repeat, RotateCcw, Scissors, SlidersHorizontal, Sparkles, SpellCheck, Split, Timer, Trash2, UserRound, UserRoundPen, Volume1, Volume2, VolumeX, Wrench,
} from '@lucide/vue'
import { newSample } from '@/application/castVoices'
import { speedEdit } from '@/application/editSound'
import { CUT_INS, overlapOf, type Placement } from '@/domain/production/overlap'
import { RESTS } from '@/application/phrasing'
import { clipOf, validTakes } from '@/application/project'
import { sampleFor } from '@/domain/casting/casting'
import { COMPLAINTS, type Complaint } from '@/domain/production/revision'
import type { Segment } from '@/domain/production/segment'
import { isSound, OWN_VOICE, type Take } from '@/domain/production/take'
import { READING_SPEEDS } from '@/domain/production/shaping'
import { SCORE, SCORES, type Clip, type Music as Tune, type Score } from '@/domain/production/timeline'
import type { RestStyle } from '@/domain/prosody/style'
import { MOOD_IDS, MOODS, type Mood } from '@/domain/story/mood'
import { plainText } from '@/domain/story/delivery'
import { isSpeech, type Ambience, type Cue, type Entry, type Speech } from '@/domain/story/story'
import { hasWord } from '@/domain/text/lexicon'
import { seconds } from '@/domain/audio/signal'
import { wav } from '@/infrastructure/audio/codec'
import { askText, confirmed } from '../ask'
import { fa } from '../digits'
import { useSoundEditor } from '../editor/soundEditor'
import { download } from '../download'
import { when, type Item, type Section } from '../menu/menu'
import { MOOD_ICONS } from '../moodIcons'
import { usePlayer } from '../player'
import { recheckedTake } from '../services'
import { useChanger } from '../stores/changer'
import { useCleaner } from '../stores/cleaner'
import { useDesk, type Picked } from '../stores/desk'
import { useImprove } from '../stores/improve'
import { useLibrary } from '../stores/library'
import { useProduction } from '../stores/production'
import { usePronunciation } from '../stores/pronunciation'
import { useRecorder } from '../stores/recorder'
import { useSettings } from '../stores/settings'
import { useSameVoice } from '../stores/sameVoice'
import { useSound } from '../stores/sound'
import { useStory } from '../stores/story'
import { useStudio } from '../stores/studio'
import { useVoices } from '../stores/voices'
import { useClipTools } from '../timeline/useClipTools'
import { editLine } from './editLine'

/** What an ElevenLabs actor can be told inside a line. Pokka passes over it. */
const TAGS: Record<string, string> = { laughs: 'می‌خندد', whispers: 'زمزمه می‌کند', sighs: 'آه می‌کشد', crying: 'گریه می‌کند', shouting: 'داد می‌زند', gasps: 'نفسش بند می‌آید', 'clears throat': 'گلو صاف می‌کند', excited: 'هیجان‌زده', slowly: 'شمرده می‌گوید' }
const KINDS: readonly [Entry['kind'], Item][] = [
  ['speech', { name: 'جملهٔ تازه', icon: MessageSquarePlus, keys: 'N' }],
  ['pause', { name: 'سکوت', icon: Timer }],
  ['cue', { name: 'صدای صحنه، مثل در زدن', icon: FileAudio }],
  ['ambience', { name: 'زمینه، مثل صدای باران', icon: AudioWaveform }],
]
export const SCORE_NAMES: Record<Score, string> = { intro: 'آهنگ شروع', music: 'موسیقی زیر قصه', outro: 'آهنگ پایان' }
const LOUDER = 3 // dB
const short = (text: string, most = 28) => (text.length > most ? `${text.slice(0, most)}…` : text)
const say = (decibels: number) => (decibels ? `${fa(Math.abs(decibels))} دسی‌بل ${decibels > 0 ? 'بلندتر' : 'آرام‌تر'}` : 'معمولی')

/** Everything that can be done, by what it is done to. The menus of the script and of the timeline are made of the same parts. */
export function useMenus() {
  const story = useStory()
  const settings = useSettings()
  const desk = useDesk()
  const production = useProduction()
  const pronunciation = usePronunciation()
  const sameVoice = useSameVoice()
  const recorder = useRecorder()
  const library = useLibrary()
  const sound = useSound()
  const studio = useStudio()
  const tools = useClipTools()
  const editor = useSoundEditor()
  const improve = useImprove()
  const voices = useVoices()
  const changer = useChanger()
  const cleaner = useCleaner()
  const player = usePlayer()

  const nameOf = (entry: Entry) => (isSpeech(entry) ? `${entry.speaker}: ${short(entry.text)}` : entry.kind === 'pause' ? 'سکوت' : entry.label || 'پایان زمینه')
  const save = (audio: Take['audio'], name: string) => download(wav(audio), `${short(name, 40).replace(/[\\/:*?"<>|…]/g, ' ').trim()}.wav`)
  const wavOf = (name: string, audio: Take['audio']): Item => ({ name: 'دانلود همین تکه (WAV)', icon: Download, run: () => save(audio, name) })

  // The library
  /** A sound of the library or of the internet for a sound of the scene; it is named after what was chosen. */
  async function soundFromLibrary(entry: Cue | Ambience) {
    const isNew = /تازه$/u.test(entry.label)
    const chosen = await library.choose(entry.kind === 'cue' ? 'effect' : 'ambience', entry.label && !isNew ? `صدایی برای «${entry.label}»` : entry.kind === 'cue' ? 'کدام صدا؟' : 'کدام زمینه؟', isNew ? '' : entry.label)
    if (!chosen) return
    await story.setCueSound(entry.id, chosen.sound, chosen.asset.credit)
    await story.editEntry<Cue | Ambience>(entry.id, { ...((isNew || !entry.label) && { label: chosen.asset.name }), ...(entry.kind === 'cue' && { seconds: Math.min(30, Number(seconds(chosen.sound).toFixed(1))) }) })
  }
  async function voiceFromLibrary(character: string, mood: Mood) {
    const chosen = await library.choose('voice', `صدای ${MOODS[mood]} برای «${character}»`)
    if (chosen) await story.addSample(newSample(character, mood, chosen.asset.file ? 'bundled' : 'library', chosen.sound), chosen.asset.credit)
  }
  async function musicFromLibrary(score: Score) {
    const chosen = await library.choose('music', SCORE_NAMES[score], '', score)
    if (chosen) await story.setMusic(score, { name: chosen.asset.name, sound: chosen.sound, gain: story.project[score]?.gain ?? 0 }, chosen.asset.credit)
  }
  const keepItem = (audio: Take['audio'], by: Parameters<typeof library.keep>[1]): Item => ({ name: 'در کتابخانه نگه دار', icon: LibraryBig, run: () => library.keep(audio, { ...by, name: short(by.name, 60) }) })

  // Lines
  async function add(after: string | undefined, kind: Entry['kind']) {
    const id = story.insert(after, kind)
    if (kind === 'speech') return editLine(id)
    desk.choose(id, true)
    desk.pane = 'subject'
  }
  const insertion = (after: string | undefined, title = 'بعد از این'): Section => ({ title, items: KINDS.map(([kind, item]) => ({ ...item, run: () => add(after, kind) })) })

  const moods = (now: string | undefined, choose: (mood: (typeof MOOD_IDS)[number]) => unknown, title = 'لحن'): Section => ({
    title, row: true, items: MOOD_IDS.map((mood) => ({ name: MOODS[mood], icon: MOOD_ICONS[mood], checked: mood === now, run: () => choose(mood) })),
  })
  /** The same with names, for who meets the icons for the first time. */
  const moodList = (now: string, choose: (mood: (typeof MOOD_IDS)[number]) => unknown): Section[] => [
    { items: MOOD_IDS.map((mood, i) => ({ name: MOODS[mood], icon: MOOD_ICONS[mood], checked: mood === now, keys: `${i + 1}`, run: () => choose(mood) })) },
  ]
  const speakers = (now: string | undefined, choose: (speaker: string) => unknown): Section[] => [
    { items: story.characters.map((name) => ({ name, icon: UserRound, checked: name === now, run: () => choose(name) })) },
    { items: [{ name: 'نقش تازه…', icon: UserRoundPen, run: async () => {
      const name = await askText('نام نقش تازه', 'اضافه کن')
      if (name) await choose(name)
    } }] },
  ]
  const setMood = (line: Speech, mood: Speech['mood']) => story.editEntry<Speech>(line.id, { mood })
  const setSpeaker = (line: Speech, speaker: string) => story.editEntry<Speech>(line.id, { speaker, certain: true })
  const moodMenu = (line: Speech) => moodList(line.mood, (mood) => setMood(line, mood))
  const speakerMenu = (line: Speech): Section[] => [...speakers(line.speaker, (name) => setSpeaker(line, name)), { items: [{ name: `صدای ${line.speaker}…`, icon: Mic, run: () => desk.show({ character: line.speaker }) }] }]

  // The selected words
  /** From the sound of the story itself when it is made, unless one of the words got another pronunciation of the user's. */
  function hear(line: Speech, { from, to, text }: Picked) {
    const segment = desk.segmentOf.get(line.id)
    const lines = story.project.entries.filter((entry): entry is Speech => isSpeech(entry) && Boolean(segment?.lineIds.includes(entry.id)))
    const at = lines.findIndex(({ id }) => id === line.id)
    const join = (parts: readonly string[]) => plainText(parts.join(' '))
    const corrected = segment?.said?.some(({ word }) => hasWord(plainText(text), word)) || pronunciation.own.pokka.some(({ word }) => hasWord(plainText(text), word))
    return pronunciation.hear(
      {
        before: join([...lines.slice(0, at).map((other) => other.text), line.text.slice(0, from)]),
        words: plainText(text),
        after: join([line.text.slice(to), ...lines.slice(at + 1).map((other) => other.text)]),
        made: segment && !corrected && story.chosen.has(segment.id) ? story.heard(segment.id, story.chosen.get(segment.id)!) : undefined,
        said: segment?.said,
      },
      { sample: clipOf(story.project, line.speaker, line.mood) },
    )
  }
  const write = (line: Speech, { from, to }: Picked, text: string) => story.editEntry<Speech>(line.id, { text: `${line.text.slice(0, from)}${text}${line.text.slice(to)}`.replace(/\s+/gu, ' ').trim() })
  const tagAt = (line: Speech, { from }: Picked, tag: string) => story.editEntry<Speech>(line.id, { text: `${line.text.slice(0, from).trimEnd()} [${tag}] ${line.text.slice(from).trimStart()}`.trim() })
  const paste = async (line: Speech, picked: Picked) => {
    const text = await navigator.clipboard.readText().catch(() => '')
    if (text) await write(line, picked, text)
  }
  const ofWords = (line: Speech, picked: Picked): Section[] => [
    {
      title: `«${short(picked.text)}»`,
      items: [
        ...when(!production.paid, { name: 'بشنو', icon: Volume2, disabled: Boolean(pronunciation.hearing), run: () => hear(line, picked) }),
        { name: 'تلفظ یا کشش کلمه', icon: SpellCheck, keys: 'Ctrl K', run: () => desk.correct(picked.from) },
        { name: 'این بخش را کس دیگری بگوید', icon: UserRoundPen, sections: () => speakers(line.speaker, (speaker) => story.carve(line.id, picked.from, picked.to, { speaker, certain: true })) },
      ],
    },
    moods(undefined, (mood) => story.carve(line.id, picked.from, picked.to, { mood }), 'این بخش با لحن'),
    {
      items: [
        { name: 'کپی', icon: Copy, keys: 'Ctrl C', run: () => navigator.clipboard.writeText(picked.text) },
        { name: 'برش', icon: Scissors, keys: 'Ctrl X', run: async () => (await navigator.clipboard.writeText(picked.text), write(line, picked, '')) },
        { name: 'چسباندن به‌جایش', icon: ClipboardPaste, keys: 'Ctrl V', run: () => paste(line, picked) },
      ],
    },
  ]
  /** The silence is chosen then, so that its length can be changed at once. */
  function pauseAt(line: Speech, at: number) {
    const { text } = line
    desk.choose(text.slice(at).trim() && text.slice(0, at).trim() ? story.pauseAt(line.id, at) : story.insert(line.id, 'pause'), true)
  }
  const atCursor = (line: Speech, picked: Picked): Item[] => [
    ...when(line.text.slice(0, picked.from).trim() && line.text.slice(picked.from).trim(),
      { name: picked.text ? 'مکث پیش از این' : 'مکث این‌جا', icon: Timer, run: () => pauseAt(line, picked.from) },
      { name: 'از این‌جا دو جمله شود', icon: Split, keys: 'Enter', run: () => story.split(line.id, picked.from) }),
    ...when(production.paid, { name: 'تگ بازی این‌جا', icon: Megaphone, sections: () => [{ items: Object.entries(TAGS).map(([tag, name]) => ({ name, icon: Megaphone, run: () => tagAt(line, picked, tag) })) }] }),
  ]

  // Sounds
  const takeName = (take: Take) => `${take.voiceId === OWN_VOICE ? 'ضبط خودم' : take.by ? 'ElevenLabs' : 'برداشت'} ${fa(take.seed)}${isSound(take) ? '' : '، شاید غلط'}`
  const takes = (segment: Segment): Section[] => {
    const all = validTakes(story.project, segment)
    const used = story.chosen.get(segment.id)
    return [
      { title: 'با انتخاب هر کدام، همان را می‌شنوی', items: all.map((take) => ({ name: takeName(take), icon: AudioLines, checked: take === used, run: () => {
        void story.pin(segment.id, take.seed)
        void player.play(`${segment.id}#${take.seed}`, story.heard(segment.id, take))
      } })) },
      { items: [
        ...when(segment.id in story.project.pins, { name: 'برنامه بهترین را انتخاب کند', icon: Sparkles, run: () => story.pin(segment.id, undefined) }),
        { name: 'چند برداشت دیگر بساز', icon: RefreshCw, run: () => production.more(segment) },
      ] },
    ]
  }
  const own = (segment: Segment): Item => ({ name: recorder.recording ? 'پایان ضبط' : 'خودم می‌گویم (ضبط)', icon: Mic, run: () => recorder.toggle(segment) })
  /** A chapter starts with this clip, or no longer. */
  function chapterAt(id: string): Item[] {
    const { chapter } = story.project.edits[id] ?? {}
    return [
      { name: chapter ? `نام فصل «${short(chapter)}»` : 'فصل تازه از این‌جا', icon: Bookmark, run: async () => {
        const name = await askText('نام فصل', 'بگذار', chapter ?? `فصل ${fa(sound.chapters.length + 1)}`)
        if (name) await studio.edit(id, { chapter: name })
      } },
      ...when(chapter, { name: 'فصل از این‌جا شروع نشود', icon: Trash2, run: () => studio.edit(id, { chapter: undefined }) }),
    ]
  }
  /** Slower or faster at the same pitch, in the sound that is there: free, and the line is heard at once. */
  const speedOf = (segment: Segment): Item => {
    const { id, speaker } = segment
    const items = (now: number | undefined, set: (speed?: number) => Promise<unknown>) =>
      [[undefined, 'خودکار'] as const, ...READING_SPEEDS].map(([speed, name]) => ({ name, icon: Gauge, checked: now === speed, run: async () => {
        await set(speed)
        const take = story.chosen.get(id)
        if (take) await player.play(`${id}#${take.seed}`, story.heard(id, take))
      } }))
    return { name: 'سرعت خواندن', icon: Gauge, sections: () => [
      { title: 'همین جمله', items: items(story.project.edits[id]?.speed, (speed) => studio.edit(id, speedEdit(story.project.edits[id], speed))) },
      { title: `همهٔ حرف‌های ${speaker}`, items: items(story.project.tracks[speaker]?.speed, (speed) => studio.setSpeed(speaker, speed)) },
    ] }
  }
  /** Whether it waits for the voice before it, jumps into it, or is said at the same time. */
  const startOf = (id: string): Item[] => {
    const clip = sound.clips.find((known) => known.id === id)
    if (clip?.onto === undefined) return []
    const item = (name: string, checked: boolean, placement: Placement): Item => ({ name, icon: MessagesSquare, checked, run: () => studio.place(clip, placement) })
    const near = (seconds: number) => typeof clip.overlap === 'number' && CUT_INS.every(([other]) => Math.abs(overlapOf(clip) - seconds) <= Math.abs(overlapOf(clip) - other))
    return [{ name: 'کی شروع شود؟', icon: MessagesSquare, sections: () => [
      { items: [item('بعد از حرف قبلی', !clip.overlap, { overlap: undefined }), item('هم‌زمان با قبلی', clip.overlap === 'together', { overlap: 'together' })] },
      { title: 'می‌پرد وسط حرف قبلی', items: CUT_INS.map(([seconds, name]) => item(name, near(seconds), { overlap: seconds })) },
    ] }]
  }
  /** ElevenLabs acts this one line of a Pokka story; the dialog shows the price on its button. */
  const paidLine = (segment: Segment): Item[] => improve.priced([segment]).map(({ cost }) => ({ name: `این جمله با ElevenLabs (${fa(cost)} واحد)…`, icon: Sparkles, run: () => improve.show([segment]) }))
  const changed = (segment: Segment, sound?: Take['audio']): Item => ({ name: sound ? 'همین ضبط با صدای نقش…' : 'بازی خودم با صدای نقش…', icon: AudioLines, run: () => changer.show(segment, sound) })
  /** Noise out of what the user recorded: a new take beside it, so the recording stays. */
  const cleanedTake = (segment: Segment, take: Take): Item => ({ name: 'پاک کردن نویز و آهنگ…', icon: Eraser, run: () => cleaner.open({
    title: `ضبط ${fa(take.seed)} از «${short(segment.text)}»`,
    sound: take.audio,
    note: 'برداشت تازه‌ای کنار ضبط خودت می‌شود؛ قبلی سر جایش می‌ماند.',
    keep: (sound) => story.addOwnTake(segment, sound),
  }) })
  const restsOf = ({ id }: Segment): Item => {
    const now = story.project.edits[id]?.rests
    const styles = Object.entries(RESTS).map(([style, { name }]): Item => ({ name, icon: Timer, checked: now === style, run: () => studio.setRests(id, style as RestStyle) }))
    return { name: 'مکث‌ها', icon: Timer, sections: () => [{ title: 'همین جمله', items: [{ name: 'مثل کل قصه', icon: Timer, checked: now === undefined, run: () => studio.setRests(id) }, ...styles] }] }
  }
  const ofSegment = (segment: Segment): Item[] => {
    const take = story.chosen.get(segment.id)
    if (!take) return [own(segment), ...paidLine(segment), changed(segment), { name: 'صدایش را بساز', icon: Hammer, keys: 'B', disabled: Boolean(production.missing) || production.waiting.has(segment.id), run: () => production.makeOne(segment) }, speedOf(segment), ...startOf(segment.id)]
    return [
      { name: 'بشنو', icon: Volume2, keys: 'L', run: () => player.play(`${segment.id}#${take.seed}`, story.heard(segment.id, take)) },
      { name: 'پخش قصه از این‌جا', icon: Play, run: () => playFromClip(segment.id) },
      { name: `برداشت‌ها (${fa(validTakes(story.project, segment).length)})`, icon: ListMusic, sections: () => takes(segment) },
      speedOf(segment),
      restsOf(segment),
      ...startOf(segment.id),
      { name: 'دوباره بساز', icon: RefreshCw, keys: 'R', run: () => production.again(segment) },
      own(segment),
      ...paidLine(segment),
      changed(segment),
      { name: 'ایراد دارد…', icon: Wrench, sections: () => [{ title: 'چه ایرادی؟ بهترش جایش می‌آید.', items: Object.entries(COMPLAINTS).map(([id, name]) => ({ name, icon: Wrench, run: () => production.complain(segment, id as Complaint) })) }] },
    ]
  }
  function playFromClip(id: string) {
    const clip = sound.clips.find((known) => known.id === id)
    if (clip) void sound.playFrom(sound.startOf(clip))
  }

  function ofLine(entry: Entry): Section[] {
    return [
      insertion(entry.id),
      {
        items: [
          { name: 'یک کپی از این', icon: CopyPlus, keys: 'Ctrl D', run: () => story.duplicate(entry.id) },
          { name: 'یک خط بالاتر', icon: ArrowUp, keys: 'Alt ↑', run: () => story.shiftEntry(entry.id, -1) },
          { name: 'یک خط پایین‌تر', icon: ArrowDown, keys: 'Alt ↓', run: () => story.shiftEntry(entry.id, 1) },
          { name: 'پاک کن', icon: Trash2, keys: 'Delete', bad: true, run: () => story.removeEntry(entry.id) },
        ],
      },
    ]
  }
  /** Of a line in the script; with words selected in it, what can be done with them comes first. */
  function lineMenu(entry: Entry, picked?: Picked): Section[] {
    if (!isSpeech(entry)) return [{ items: when(story.project.cueSounds[entry.id], { name: 'بشنو', icon: Volume2, run: () => player.play(entry.id, story.project.cueSounds[entry.id]!) }).concat(entry.kind === 'pause' ? [] : { name: 'صدا از کتابخانه و اینترنت', icon: LibraryBig, run: () => soundFromLibrary(entry) }).concat({ name: 'تنظیم‌هایش', icon: SlidersHorizontal, run: () => (desk.pane = 'subject') }) }, ...ofLine(entry)]
    const segment = desk.segmentOf.get(entry.id)
    if (picked?.text) return [...ofWords(entry, picked), { items: [...atCursor(entry, picked), ...(segment ? paidLine(segment) : []), { name: 'کارهای کل این جمله', icon: Clipboard, sections: () => lineMenu(entry) }] }]
    return [
      ...(segment ? [{ items: ofSegment(segment) }] : []),
      moods(entry.mood, (mood) => setMood(entry, mood)),
      { items: [{ name: 'گوینده', icon: UserRound, sections: () => speakerMenu(entry) }, { name: 'تلفظ کلمه‌ها', icon: SpellCheck, run: () => (desk.choose(entry.id), desk.correct(0)) }, ...(picked ? atCursor(entry, picked) : []), ...(segment ? chapterAt(segment.id) : [])] },
      { items: [{ name: 'خط تازه، جابه‌جایی و پاک کردن', icon: PencilLine, sections: () => ofLine(entry) }] },
    ]
  }

  /** Of the chosen clip on the timeline; `at` is the time that was pointed at. */
  function clipMenu(clip: Clip, at: number): Section[] {
    const segment = story.segments.find(({ id }) => id === clip.id)
    const edit = story.project.edits[clip.id] ?? {}
    const louder = (by: number) => tools.gain((edit.gain ?? 0) + by)
    return [
      { items: segment ? ofSegment(segment) : [{ name: 'بشنو', icon: Volume2, disabled: clip.planned, run: () => player.play(clip.id, clip.sound) }, { name: 'پخش قصه از این‌جا', icon: Play, run: () => sound.playFrom(sound.startOf(clip)) }, ...startOf(clip.id)] },
      ...(clip.planned ? [] : [{
        title: `بلندی: ${say(edit.gain ?? 0)}`,
        items: [
          { name: 'بلندتر', icon: Volume2, keys: '+', run: () => louder(LOUDER) },
          { name: 'آرام‌تر', icon: Volume1, keys: '-', run: () => louder(-LOUDER) },
          { name: edit.muted ? 'شنیده شود' : 'بی‌صدا', icon: edit.muted ? Volume2 : VolumeX, keys: 'M', run: tools.mute },
          { name: 'پشت سر هم پخش شود', icon: Repeat, keys: 'P', run: tools.repeat },
        ],
      }, {
        items: [{ name: 'ویرایش صدا: منحنی و افکت‌ها', icon: AudioWaveform, keys: 'E', run: () => editor.open(clip.id) }],
      }, {
        title: 'برش و سکوت، همین‌جا که کلیک کردی',
        items: [
          { name: 'نیم ثانیه سکوت این‌جا', icon: Timer, disabled: !tools.has(at), run: () => tools.silenceAt(at) },
          { name: 'پیش از این‌جا بریده شود', icon: Scissors, disabled: !tools.has(at), run: () => tools.cutBefore(at) },
          { name: 'بعد از این‌جا بریده شود', icon: Scissors, disabled: !tools.has(at), run: () => tools.cutAfter(at) },
          ...when(tools.marked.value, { name: 'حذف بازهٔ علامت‌خورده', icon: Scissors, keys: 'X', run: tools.takeOut }),
          ...when(edit.splices?.length, { name: 'برش‌ها و سکوت‌های داخلی را بردار', icon: RotateCcw, run: tools.mend }),
        ],
      }]),
      {
        items: [
          { name: 'سکوت پیش از این', icon: Timer, sections: () => [{ title: `الان ${fa(Number(clip.gap.toFixed(2)))} ثانیه`, items: [0, 0.3, 0.5, 1, 2, 3].map((gap) => ({ name: gap ? `${fa(gap)} ثانیه` : 'بی‌فاصله', icon: Timer, checked: Math.abs(clip.gap - gap) < 0.03, run: () => studio.place(clip, { overlap: undefined, gap }) })) }] },
          ...when(!clip.planned, wavOf(clip.label, clip.sound), keepItem(clip.sound, { name: clip.label, kind: segment ? 'voice' : 'effect', credit: story.project.credits[clip.id] })),
          ...chapterAt(clip.id),
          ...when(clip.id in story.project.edits, { name: 'همه‌چیز این تکه مثل اول', icon: RotateCcw, run: () => studio.reset(clip.id) }),
          { name: 'متن و خط‌ها', icon: PencilLine, sections: () => {
            const line = story.project.entries.find(({ id }) => id === (segment?.lineIds[0] ?? clip.id))
            return line ? ofLine(line) : []
          } },
        ],
      },
    ]
  }

  /** The built-in recogniser can be wrong about Persian; this one hears the take again and keeps the better judgement. */
  async function recheck(segment: Segment, take: Take) {
    try {
      const again = await recheckedTake(settings.elevenLabsKey, pronunciation.own, story.project, segment, take)
      await story.setTakes(segment.id, (story.project.takes[segment.id] ?? []).map((old) => (old.seed === take.seed ? again : old)))
      await confirmed(isSound(again) ? 'تلفظ درست شنیده شد' : 'شاید غلط خوانده شده', 'باشد', `ElevenLabs شنید: «${again.heard}»`)
    } catch (problem) {
      await confirmed('بازبینی نشد', 'باشد', problem instanceof Error ? problem.message : String(problem))
    }
  }
  function takeMenu(segment: Segment, take: Take): Section[] {
    return [{ items: [
      { name: 'بشنو', icon: Volume2, run: () => player.play(`${segment.id}#${take.seed}`, story.heard(segment.id, take)) },
      { name: 'همین در قصه باشد', icon: Headphones, checked: story.chosen.get(segment.id) === take, run: () => story.pin(segment.id, take.seed) },
      ...when(take.voiceId === OWN_VOICE, changed(segment, take.audio), cleanedTake(segment, take)),
      ...when(Boolean(settings.elevenLabsKey.trim()), { name: 'بازبینی دقیق‌تر تلفظ با ElevenLabs (کمتر از یک سنت)', icon: SpellCheck, run: () => recheck(segment, take) }),
      wavOf(segment.text, story.heard(segment.id, take)),
      keepItem(story.heard(segment.id, take), { name: `${segment.speaker}: ${segment.text}`, kind: 'voice', mood: segment.mood }),
      { name: 'این برداشت پاک شود', icon: Trash2, bad: true, run: () => story.dropTake(segment.id, take.seed) },
    ] }]
  }

  async function rename(character: string) {
    const name = await askText(`نام تازهٔ «${character}»`, 'عوض کن', character, 'در همهٔ قصه عوض می‌شود. اگر نام یک نقش دیگر را بنویسی، هر دو یکی می‌شوند.')
    if (!name || name === character) return
    await story.rename(character, name)
    desk.show({ character: name })
  }
  async function remakeAll(character: string) {
    const segments = story.segments.filter((segment) => segment.speaker === character && story.chosen.has(segment.id))
    if (await confirmed(`${fa(segments.length)} تکهٔ «${character}» دوباره ساخته شود؟`, 'دوباره بساز', 'برداشت‌های قبلی این جمله‌ها کنار می‌روند.')) await production.remake(segments)
  }
  const ofTrack = (name: string): Section => {
    const track = story.project.tracks[name] ?? {}
    return { title: `بلندی: ${say(track.gain ?? 0)}`, items: [
      { name: track.muted ? 'شنیده شود' : 'بی‌صدا', icon: track.muted ? Volume2 : VolumeX, run: () => studio.setTrack(name, { muted: !track.muted }) },
      { name: track.solo ? 'همه شنیده شوند' : 'فقط همین شنیده شود', icon: Headphones, run: () => studio.setTrack(name, { solo: !track.solo }) },
      { name: 'بلندتر', icon: Volume2, run: () => studio.setTrack(name, { gain: Math.min(6, (track.gain ?? 0) + LOUDER) }) },
      { name: 'آرام‌تر', icon: Volume1, run: () => studio.setTrack(name, { gain: Math.max(-12, (track.gain ?? 0) - LOUDER) }) },
    ] }
  }
  function characterMenu(character: string): Section[] {
    const sample = sampleFor(story.project.samples, character, 'neutral')
    const first = story.project.entries.find((entry) => isSpeech(entry) && entry.speaker === character)
    return [
      { items: [
        ...when(sample, { name: 'صدایش را بشنو', icon: Volume2, run: () => player.play(sample!.id, sample!.audio) }),
        { name: 'صدایش را عوض کن', icon: Mic, run: () => desk.show({ character }) },
        { name: 'صدا از کتابخانه', icon: LibraryBig, run: () => voiceFromLibrary(character, 'neutral') },
        { name: 'صدای آماده از ElevenLabs…', icon: AudioLines, run: () => voices.open(character) },
        ...when(sample, keepItem(sample?.audio ?? new Float32Array(), { name: `صدای ${character}`, kind: 'voice', mood: sample?.mood, credit: sample && story.project.credits[sample.id] })),
        ...when(sample, { name: 'همین صدا با لحن دیگر', icon: Sparkles, sections: () => [{ title: 'ElevenLabs بازی می‌کند، Pokka از رویش می‌گوید', items: MOOD_IDS.filter((mood) => mood !== 'neutral').map((mood) => ({ name: MOODS[mood], icon: MOOD_ICONS[mood], run: () => sameVoice.open(character, mood) })) }] }),
        { name: 'تغییر نام', icon: PencilLine, run: () => rename(character) },
      ] },
      { items: [
        { name: 'اولین جمله‌اش', icon: MessageSquarePlus, run: () => desk.choose(first?.id, true) },
        { name: 'همهٔ جمله‌هایش را دوباره بساز', icon: RefreshCw, disabled: !story.segments.some((segment) => segment.speaker === character && story.chosen.has(segment.id)), run: () => remakeAll(character) },
        ...when(!production.paid, { name: 'جمله‌هایش با ElevenLabs…', icon: Sparkles, run: () => improve.show(story.segments.filter((segment) => segment.speaker === character)) }),
      ] },
      ofTrack(character),
    ]
  }
  const trackMenu = (name: string): Section[] => (story.characters.includes(name) ? characterMenu(name) : [ofTrack(name)])

  /** Of an empty place on the timeline. */
  function placeMenu(at: number, view: { fit(): void }): Section[] {
    const before = sound.clips.findLast((clip) => sound.startOf(clip) <= at)
    const segment = story.segments.find(({ id }) => id === before?.id)
    return [
      { items: [{ name: 'پخش از این‌جا', icon: Play, disabled: sound.isSilent, run: () => sound.playFrom(at) }, { name: 'همهٔ قصه در یک نگاه', icon: SlidersHorizontal, run: view.fit }, { name: 'آهنگ', icon: Music, sections: () => [{ items: scoreItems() }] }] },
      insertion(segment?.lineIds.at(-1) ?? before?.id, 'این‌جا بگذار'),
    ]
  }
  const scoreItems = (): Item[] => SCORES.map((score) => ({ name: SCORE_NAMES[score], icon: Music, checked: Boolean(story.project[score]), run: () => musicFromLibrary(score) }))
  const musicMenu = (score: Score, music: Tune): Section[] => [{ title: `بلندی: ${say(music.gain)}`, items: [
    { name: 'فقط همین را بشنو', icon: Volume2, run: () => player.play(score, music.sound) },
    { name: 'ویرایش صدا: منحنی و افکت‌ها', icon: AudioWaveform, run: () => editor.open(score) },
    { name: 'بلندتر', icon: Volume2, run: () => studio.musicGain(score, Math.min(12, music.gain + LOUDER)) },
    { name: 'آرام‌تر', icon: Volume1, run: () => studio.musicGain(score, Math.max(-12, music.gain - LOUDER)) },
    ...when(score === 'music', { name: 'در سکوت‌ها بالا بیاید', icon: AudioLines, checked: Boolean(story.project.tracks[SCORE]?.rises), run: () => studio.setTrack(SCORE, { rises: !story.project.tracks[SCORE]?.rises }) }),
    { name: 'آهنگ دیگر', icon: Music, run: () => musicFromLibrary(score) },
    { name: 'بردار', icon: Trash2, bad: true, run: () => story.setMusic(score, undefined) },
  ] }]

  const startMenu = (): Section[] => [insertion(undefined, 'در آغاز قصه')]

  return { soundFromLibrary, voiceFromLibrary, musicFromLibrary, scoreItems, pauseAt, add, hear, rename, setMood, playFromClip, nameOf, lineMenu, moodMenu, speakerMenu, clipMenu, takeMenu, characterMenu, trackMenu, placeMenu, musicMenu, startMenu }
}
