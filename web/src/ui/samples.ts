import foxAndCrow from '../../stories/fox-and-crow.txt?raw'
import kadoo from '../../stories/kadoo.txt?raw'
import lionAndMouse from '../../stories/lion-and-mouse.txt?raw'
import shangool from '../../stories/shangool.txt?raw'

export interface SampleStory {
  /** Its finished play is public/samples/<id>.mp3, made by this program with its own ready voices. */
  id: string
  title: string
  about: string
  characters: readonly string[]
  source: string
}

export const SAMPLES: readonly SampleStory[] = [
  { id: 'kadoo', title: 'کدوی قلقله‌زن', about: 'پیرزن زرنگی که با کدو از دست گرگ در می‌رود', characters: ['پیرزن', 'گرگ'], source: kadoo },
  { id: 'lion-and-mouse', title: 'شیر و موش', about: 'هیچ دوستی کوچک نیست', characters: ['شیر', 'موش'], source: lionAndMouse },
  { id: 'shangool', title: 'شنگول و منگول', about: 'در را برای هر صدایی باز نکنید', characters: ['خانم بزی', 'گرگ', 'شنگول'], source: shangool },
  { id: 'fox-and-crow', title: 'روباه و کلاغ', about: 'متن سادهٔ داستانی، بدون نوشتن نقش‌ها', characters: ['روباه', 'کلاغ'], source: foxAndCrow },
]
