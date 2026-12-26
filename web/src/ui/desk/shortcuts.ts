import { MOOD_IDS } from '@/domain/story/mood'
import { isSpeech } from '@/domain/story/story'
import { validTakes } from '@/application/project'
import { usePlayer } from '../player'
import { useSoundEditor } from '../editor/soundEditor'
import { useDesk } from '../stores/desk'
import { useProduction } from '../stores/production'
import { useReview } from '../stores/review'
import { useSound } from '../stores/sound'
import { useStory } from '../stores/story'
import { useClipTools } from '../timeline/useClipTools'
import { editLine } from './editLine'
import { useNextStep } from './nextStep'

/** What the keys do, as ShortcutsDialog.vue shows it. */
export const SHORTCUTS: readonly [title: string, keys: readonly [keys: string, what: string][]][] = [
  ['شنیدن', [['Space', 'پخش و مکث قصه'], ['Home', 'برو به اول قصه'], [', .', 'تکهٔ قبل و بعد در تایم‌لاین'], ['P', 'تکرار همین تکه؛ دوباره: بس است'], ['L', 'شنیدن همین جمله'], ['[ ]', 'برداشت قبل و بعد']]],
  ['نوشتن', [['Enter', 'نوشتن در جمله؛ دوباره: جملهٔ بعد'], ['Esc', 'بیرون آمدن از نوشتن'], ['N', 'جملهٔ تازه بعد از این'], ['Ctrl D', 'یک کپی از این'], ['Alt ↑ ↓', 'جابه‌جا کردن خط'], ['Delete', 'پاک کردن خط'], ['1 … 7', 'لحن جمله'], ['Ctrl K', 'درست کردن تلفظ']]],
  ['ساختن', [['Ctrl Enter', 'قدم بعدی، همان دکمهٔ نارنجی'], ['B', 'ساختن همین جمله'], ['R', 'دوباره ساختنش']]],
  ['چیدن', [['↑ ↓', 'خط قبل و بعد'], ['Shift ← →', 'زودتر یا دیرتر؛ زودتر از صفر یعنی روی حرف قبلی'], ['+ −', 'بلندتر و آرام‌تر'], ['M', 'بی‌صدا'], ['E', 'ویرایش صدا: منحنی بلندی و افکت‌ها'], ['S', 'نیم ثانیه سکوت در جای نشانگر'], ['Q W', 'بریدن پیش و بعد از نشانگر'], ['Shift + کشیدن', 'علامت زدن یک بازه روی خط‌کش'], ['X', 'حذف بازه از تکه'], ['Esc', 'برداشتن علامت بازه'], ['T', 'باز و بسته کردن تایم‌لاین'], ['Shift F10', 'همهٔ کارهای ممکن، مثل کلیک راست']]],
  ['همه‌جا', [['Ctrl F', 'جست‌وجوی جمله‌ها و همهٔ کارها'], ['V', 'مرور: جمله‌هایی که بهتر است بشنوی'], ['Ctrl Z', 'برگرداندن'], ['Ctrl Y', 'انجام دوباره'], ['?', 'همین راهنما']]],
]

/** Fields of a form, where the keys of the story mean something else or nothing. */
const FIELDS = 'input:not([type="range"], [type="radio"], [type="checkbox"]), textarea, select'
const LETTERS = `[role="textbox"], ${FIELDS}`
const FROM_FIELDS = ['Ctrl+Enter', 'Ctrl+KeyF']

/** The keyboard of the studio. Letters go by their place on the keyboard, so that they work in Persian too. */
export function useShortcuts(view: { help(): void; fold(): void; find(): void }) {
  const story = useStory()
  const desk = useDesk()
  const sound = useSound()
  const tools = useClipTools()
  const editor = useSoundEditor()
  const production = useProduction()
  const next = useNextStep()
  const player = usePlayer()
  const review = useReview()

  const line = () => desk.line
  const take = () => desk.segment && story.chosen.get(desk.segment.id)
  function hear() {
    const [segment, used] = [desk.segment, take()]
    if (segment && used) player.toggle(`${segment.id}#${used.seed}`, story.heard(segment.id, used))
  }
  function turnTake(by: number) {
    const { segment } = desk
    if (!segment) return
    const all = validTakes(story.project, segment)
    const wanted = all[(all.indexOf(take()!) + by + all.length) % all.length]
    if (!wanted) return
    void story.pin(segment.id, wanted.seed)
    void player.play(`${segment.id}#${wanted.seed}`, story.heard(segment.id, wanted))
  }
  const louder = (by: number) => tools.gain((tools.edit.value.gain ?? 0) + by)
  function remove() {
    const gone = line()?.id
    if (!gone) return
    const { entries } = story.project
    const at = entries.findIndex(({ id }) => id === gone)
    const neighbour = entries[at + 1] ?? entries[at - 1]
    void story.removeEntry(gone)
    desk.choose(neighbour?.id, true)
  }
  const make = () => desk.segment && !production.missing && (take() ? production.more : production.makeOne)(desk.segment)

  const KEYS: Record<string, () => unknown> = {
    Space: sound.toggle,
    Home: () => sound.goTo(0),
    ArrowUp: () => desk.step(-1),
    ArrowDown: () => desk.step(1),
    'Shift+ArrowLeft': () => tools.move(-0.1),
    'Shift+ArrowRight': () => tools.move(0.1),
    Enter: () => line() && isSpeech(line()!) && editLine(line()!.id),
    KeyL: hear,
    KeyB: make,
    KeyR: () => desk.segment && take() && production.again(desk.segment),
    KeyM: tools.mute,
    KeyS: () => tools.silenceAt(sound.at),
    KeyQ: () => tools.cutBefore(sound.at),
    KeyW: () => tools.cutAfter(sound.at),
    KeyX: tools.takeOut,
    KeyP: tools.repeat,
    KeyE: () => tools.usable.value && editor.open(tools.clip.value!.id),
    Comma: () => tools.hop(-1),
    Period: () => tools.hop(1),
    Escape: () => (sound.loop = undefined),
    KeyN: () => editLine(story.insert(line()?.id ?? story.project.entries.at(-1)?.id, 'speech')),
    KeyT: view.fold,
    KeyV: () => (review.open = true),
    Slash: view.find,
    BracketLeft: () => turnTake(-1),
    BracketRight: () => turnTake(1),
    Equal: () => louder(1),
    'Shift+Equal': () => louder(1),
    NumpadAdd: () => louder(1),
    Minus: () => louder(-1),
    NumpadSubtract: () => louder(-1),
    Delete: remove,
    'Shift+Slash': view.help,
  }
  MOOD_IDS.forEach((mood, i) => (KEYS[`Digit${i + 1}`] = () => line() && isSpeech(line()!) && story.editEntry(line()!.id, { mood })))
  /** What is being written is a part of the story only once the field is left. */
  function written() {
    const field = document.activeElement as HTMLElement | null
    if (field?.matches(LETTERS)) field.blur()
  }
  /** These work while writing too. */
  const ALWAYS: Record<string, () => unknown> = {
    'Ctrl+KeyZ': story.undo,
    'Ctrl+Shift+KeyZ': story.redo,
    'Ctrl+KeyY': story.redo,
    'Ctrl+KeyF': view.find,
    'Ctrl+KeyD': () => (written(), line() && story.duplicate(line()!.id)),
    'Ctrl+KeyK': () => line() && isSpeech(line()!) && desk.correct(),
    'Ctrl+Enter': () => {
      written()
      return next.value?.run()
    },
    'Alt+ArrowUp': () => (written(), line()) && story.shiftEntry(line()!.id, -1),
    'Alt+ArrowDown': () => (written(), line()) && story.shiftEntry(line()!.id, 1),
  }

  return function press(event: KeyboardEvent) {
    if (event.defaultPrevented || document.querySelector('dialog[open], [popover]:popover-open')) return
    const target = event.target as HTMLElement
    const writing = Boolean(target.closest(LETTERS))
    const keys = `${event.ctrlKey || event.metaKey ? 'Ctrl+' : ''}${event.altKey ? 'Alt+' : ''}${event.shiftKey ? 'Shift+' : ''}${event.code}`
    // Letters that are being written are undone, and brought back, by the browser itself.
    const now = line()
    if (writing && /Key[ZY]$/u.test(keys) && !(target.matches('[role="textbox"]') && now && isSpeech(now) && target.textContent === now.text)) return
    if (target.closest(FIELDS) && !FROM_FIELDS.includes(keys)) return
    const act = ALWAYS[keys] ?? (writing ? undefined : KEYS[keys])
    if (!act) return
    // A control that was reached with the keyboard keeps the keys that work it.
    if (target.matches(':focus-visible') && target.matches('button:not(.clip), a, summary, input') && (/^(?:Space|Enter)$/u.test(keys) || (target.matches('input') && keys.includes('Arrow')))) return
    event.preventDefault()
    act()
  }
}
