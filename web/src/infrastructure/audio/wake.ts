/** Loudspeakers, above all wireless ones, sleep when nothing sounds, and swallow the start of the next sound while they wake up. */
const WAKING = 400 // ms
const AWAKE = 45_000 // ms after the last sound
const HUSH = 1e-4 // a factor: far below hearing, but some devices sleep through exact silence

let context: AudioContext | undefined
let timer = 0

function begin(): AudioContext {
  const made = new AudioContext({ latencyHint: 'playback' })
  const buffer = made.createBuffer(1, made.sampleRate, made.sampleRate)
  buffer.getChannelData(0).forEach((_, i, samples) => (samples[i] = (Math.random() * 2 - 1) * HUSH))
  const source = new AudioBufferSourceNode(made, { buffer, loop: true })
  source.connect(made.destination)
  source.start()
  return made
}

/** Done when the loudspeaker plays: at once when something sounded a moment ago. */
export async function wake(): Promise<void> {
  const slept = context?.state !== 'running'
  context ??= begin()
  clearTimeout(timer)
  timer = window.setTimeout(() => void context?.suspend(), AWAKE)
  if (!slept) return
  await Promise.race([context.resume(), new Promise((done) => setTimeout(done, WAKING))])
  await new Promise((done) => setTimeout(done, WAKING))
}
