import { AudioLines, CircleHelp, Download, FileMusic, FileText, Hammer, House, Keyboard, Music, PanelBottom, Play, Redo2, Replace, SearchCheck, Settings2, Timer, Undo2, UserRound, WandSparkles } from '@lucide/vue'
import { RESTS } from '@/application/phrasing'
import { normalizeCharacters } from '@/domain/text/persian'
import { isSpeech, type Entry } from '@/domain/story/story'
import { askText } from '../ask'
import { fa } from '../digits'
import { when, type Item, type Section } from '../menu/menu'
import { useDesk } from '../stores/desk'
import { useProduction } from '../stores/production'
import { useReview } from '../stores/review'
import { useSound } from '../stores/sound'
import { useStory } from '../stores/story'
import { useMenus } from './useMenus'
import { useNextStep } from './nextStep'

/** Places outside of the studio, and parts of its page. */
export interface Ways {
  home(): void
  source(): void
  guide(): void
  shortcuts(): void
  fold(): void
}
export interface Found {
  lines: readonly Entry[]
  acts: readonly Item[]
}

const plain = (text: string) => normalizeCharacters(text).replace(/\u200c/gu, ' ').toLowerCase()
const MOST = { lines: 30, acts: 14 }

/** Everything the program can do and every line, by its words: nobody has to know where a button is. */
export function useCommands(ways: Ways) {
  const story = useStory()
  const desk = useDesk()
  const production = useProduction()
  const sound = useSound()
  const review = useReview()
  const menus = useMenus()
  const next = useNextStep()

  /** What is behind an item comes after its name: «سرعت خواندن: شمرده». */
  const flat = (sections: readonly Section[], before = ''): Item[] =>
    sections.flatMap(({ title, items }) =>
      items.flatMap((item): Item[] => (item.sections ? (before ? [] : flat(item.sections(), item.name.replace(/…$/u, ''))) : [{ ...item, name: [before, title && before ? title : '', item.name].filter(Boolean).join('، ') }])),
    )

  const everywhere = (): Item[] => [
    ...when(next.value && !production.running, { name: next.value?.action ?? '', icon: next.value?.icon ?? Hammer, keys: 'Ctrl Enter', run: () => next.value?.run() }),
    { name: 'مرور قصه: جمله‌های مشکوک', icon: SearchCheck, keys: 'V', run: () => (review.open = true) },
    ...when(!production.paid && !production.running && production.remaining.length, { name: 'همه را خودت تا آخر بساز', icon: WandSparkles, run: production.finishAlone }),
    { name: 'پخش و مکث قصه', icon: Play, keys: 'Space', disabled: sound.isSilent, run: sound.toggle },
    { name: 'خروجی: MP3، WAV، کتاب صوتی، صفحه و ویدیو', icon: FileMusic, disabled: sound.isSilent, run: () => (sound.finishing = true) },
    { name: 'زیرنویس (SRT)', icon: Download, disabled: sound.isSilent, run: sound.saveSubtitles },
    { name: 'پشتیبان کامل قصه', icon: Download, run: sound.saveBackup },
    ...Object.entries(RESTS).map(([id, { name }]): Item => ({ name: `مکث در کل قصه: ${name}`, icon: Timer, checked: (story.project.rests ?? 'natural') === id, run: () => review.setRests(id as keyof typeof RESTS) })),
    { name: 'چه کسی صداها را می‌سازد: Pokka یا ElevenLabs', icon: Settings2, run: () => desk.show('maker') },
    { name: 'صداهای صحنه و آهنگ', icon: AudioLines, run: () => desk.show('sounds') },
    ...menus.scoreItems().map((item) => ({ ...item, icon: Music })),
    { name: 'برگرداندن', icon: Undo2, keys: 'Ctrl Z', disabled: !story.canUndo, run: story.undo },
    { name: 'انجام دوباره', icon: Redo2, keys: 'Ctrl Y', disabled: !story.canRedo, run: story.redo },
    { name: 'تایم‌لاین باز یا بسته', icon: PanelBottom, keys: 'T', run: ways.fold },
    { name: 'متن خام قصه', icon: FileText, run: ways.source },
    { name: 'همهٔ قصه‌ها', icon: House, run: ways.home },
    { name: 'راهنما', icon: CircleHelp, run: ways.guide },
    { name: 'میان‌برهای کیبورد', icon: Keyboard, keys: '?', run: ways.shortcuts },
  ]
  const ofCharacters = (): Item[] =>
    story.characters.flatMap((name) => [
      { name: `${name}: صدا و تنظیم‌ها`, icon: UserRound, run: () => desk.show({ character: name }) },
      ...flat(menus.characterMenu(name)).map((item) => ({ ...item, name: `${name}: ${item.name}` })),
    ])
  const ofLine = (): Item[] => (desk.line ? flat(menus.lineMenu(desk.line)).map((item) => ({ ...item, name: `این جمله: ${item.name}` })) : [])

  async function replace(from: string, count: number) {
    const to = await askText(`به‌جای «${from}» چه بنویسم؟`, 'عوض کن', from, `در ${fa(count)} جمله عوض می‌شود و صدای همین جمله‌ها باید دوباره ساخته شود. با Ctrl+Z برمی‌گردد.`)
    if (to !== undefined && to !== from) await story.replaceWords(from, to)
  }

  return function find(query: string): Found {
    const wanted = plain(query).split(/\s+/u).filter(Boolean)
    const fits = (text: string) => {
      const inside = plain(text)
      return wanted.every((word) => inside.includes(word))
    }
    if (!wanted.length) return { lines: [], acts: [...everywhere(), ...ofLine()].filter(({ disabled }) => !disabled).slice(0, MOST.acts) }
    const lines = story.project.entries.filter((entry) => (isSpeech(entry) ? fits(`${entry.speaker} ${entry.text}`) : entry.kind !== 'pause' && fits(entry.label)))
    const exact = story.project.entries.filter((entry) => isSpeech(entry) && entry.text.includes(query.trim())).length
    return {
      lines: lines.slice(0, MOST.lines),
      acts: [
        ...[...everywhere(), ...ofLine(), ...ofCharacters()].filter(({ name, disabled }) => !disabled && fits(name)).slice(0, MOST.acts),
        ...when(exact, { name: `«${query.trim()}» را در ${fa(exact)} جمله عوض کن…`, icon: Replace, run: () => replace(query.trim(), exact) }),
      ],
    }
  }
}
