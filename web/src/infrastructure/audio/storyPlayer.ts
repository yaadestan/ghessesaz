import { RATE, type Samples } from '@/domain/audio/signal'
import { layersOf, leadOf, lengthOf, loudnessOf, type Backing, type Clip } from '@/domain/production/timeline'

const AHEAD = 6 // seconds that are given to the browser before they sound
const EVERY = 1000 // ms
const START = 0.06 // seconds until the first sound

const buffers = new WeakMap<Samples, AudioBuffer>()
function bufferOf(context: BaseAudioContext, sound: Samples): AudioBuffer {
  const known = buffers.get(sound)
  if (known) return known
  const buffer = context.createBuffer(1, sound.length, RATE)
  buffer.copyToChannel(sound, 0)
  buffers.set(sound, buffer)
  return buffer
}

/** Plays the clips and what is under them from their places, without mixing them first: a change is heard at once, however long the story is. */
export class StoryPlayer {
  private context?: AudioContext
  private output?: GainNode
  private meter?: AnalyserNode
  private timer = 0
  private startedAt = 0
  private from = 0

  async play(clips: readonly Clip[], backing: Backing, from: number): Promise<void> {
    this.stop()
    const context = (this.context ??= new AudioContext({ latencyHint: 'playback' }))
    const output = context.createGain()
    this.output = output
    this.meter = context.createAnalyser()
    output.connect(this.meter).connect(context.destination)
    await context.resume()
    if (this.output !== output) return // stopped or started again meanwhile
    this.from = from
    this.startedAt = context.currentTime + START
    this.playLayers(backing, lengthOf(clips, backing))
    const lead = leadOf(backing)
    const waiting = clips.filter((clip) => !clip.muted && (clip.start + clip.sound.length) / RATE + lead > from)
    const schedule = () => {
      while (waiting[0] && waiting[0].start / RATE + lead < this.time + AHEAD) {
        const clip = waiting.shift()!
        this.sound(clip.sound, clip.start / RATE + lead, clip.gain)
      }
    }
    schedule()
    this.timer = window.setInterval(schedule, EVERY)
  }

  /** Seconds since the start of the story. */
  get time(): number {
    return this.context ? this.from + Math.max(0, this.context.currentTime - this.startedAt) : 0
  }

  /** The loudness now, in dB. */
  level(): number {
    if (!this.meter) return -Infinity
    const wave = new Float32Array(this.meter.fftSize)
    this.meter.getFloatTimeDomainData(wave)
    return 10 * Math.log10(wave.reduce((sum, x) => sum + x * x, 0) / wave.length + 1e-9)
  }

  stop(): void {
    clearInterval(this.timer)
    this.output?.disconnect()
    this.output = this.meter = undefined
  }

  /** The clock of the browser's sound for a time of the story. */
  private at(time: number): number {
    return this.startedAt + time - this.from
  }

  private sound(sound: Samples, start: number, gain: number): AudioBufferSourceNode {
    const source = new AudioBufferSourceNode(this.context!, { buffer: bufferOf(this.context!, sound) })
    source.connect(new GainNode(this.context!, { gain })).connect(this.output!)
    source.start(Math.max(this.startedAt, this.at(start)), Math.max(0, this.from - start))
    return source
  }

  private playLayers(backing: Backing, length: number): void {
    for (const layer of layersOf(backing, length)) {
      const [begins, ends] = [layer.start / RATE, layer.end / RATE]
      if (ends <= this.from) continue
      const buffer = bufferOf(this.context!, layer.sound)
      const source = new AudioBufferSourceNode(this.context!, { buffer, loop: true })
      const volume = new GainNode(this.context!, { gain: 0 })
      const first = Math.max(begins, this.from)
      const points = loudnessOf(layer)
      const next = Math.max(1, points.findIndex(({ at }) => at > first))
      const [before, after] = [points[next - 1]!, points[next]!]
      volume.gain.setValueAtTime(before.gain + ((after.gain - before.gain) * (first - before.at)) / (after.at - before.at), this.at(first))
      for (const { at, gain } of points.slice(next)) volume.gain.linearRampToValueAtTime(gain, this.at(at))
      source.connect(volume).connect(this.output!)
      source.start(this.at(first), Math.max(0, this.from - begins) % buffer.duration)
      source.stop(this.at(ends))
    }
  }
}
