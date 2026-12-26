import type { Samples } from '@/domain/audio/signal'
import { decode } from './codec'

/** One recording, without the browser's noise suppression, which smears a voice that is going to be copied. */
export class Microphone {
  private constructor(
    private readonly stream: MediaStream,
    private readonly recorder: MediaRecorder,
    private readonly parts: Blob[],
  ) {}

  static async start(): Promise<Microphone> {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } })
    const recorder = new MediaRecorder(stream)
    const parts: Blob[] = []
    recorder.ondataavailable = ({ data }) => parts.push(data)
    recorder.start()
    return new Microphone(stream, recorder, parts)
  }

  async stop(): Promise<Samples> {
    // It has ended by itself when the microphone was unplugged.
    if (this.recorder.state !== 'inactive') {
      const stopped = new Promise((resolve) => this.recorder.addEventListener('stop', resolve, { once: true }))
      this.recorder.stop()
      await stopped
    }
    for (const track of this.stream.getTracks()) track.stop()
    return decode(await new Blob(this.parts).arrayBuffer())
  }
}
