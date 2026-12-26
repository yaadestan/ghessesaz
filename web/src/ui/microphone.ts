import { ref } from 'vue'
import type { Samples } from '@/domain/audio/signal'
import { Microphone } from '@/infrastructure/audio/microphone'

export const NO_MICROPHONE = 'به میکروفون دسترسی ندارم. در نوار آدرس مرورگر اجازه‌اش را بده.'

/** One recording at a time. Whoever goes away while it runs has to stop it, or the browser goes on listening. */
export function useMicrophone() {
  const listening = ref(false)
  let open: Microphone | undefined
  let turn = 0

  /** Whether it listens now; not when it was stopped while the browser was still asking the user. */
  async function start(): Promise<boolean> {
    const mine = ++turn
    const started = await Microphone.start()
    if (mine !== turn) return void started.stop().catch(() => {}), false
    open = started
    return (listening.value = true)
  }
  async function stop(): Promise<Samples | undefined> {
    turn++
    const recorded = open
    open = undefined
    listening.value = false
    return recorded?.stop()
  }
  /** Stops, and forgets what was recorded. */
  const drop = () => void stop().catch(() => {})

  return { listening, start, stop, drop }
}
