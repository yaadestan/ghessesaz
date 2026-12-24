import type { OnProgress } from '@/application/ports'

const POKKA = 'https://huggingface.co/bgub/pokka/resolve/main/pokka-q8'
const TINYASR = 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models'
const TINYASR_CODE = 'https://raw.githubusercontent.com/dkaraush/tinyasr/39021c5372df3d311c9968583c60331e03ab097b/web'

/** Files of the models: from the local engine when it has them, else from where they are published. */
export const ASSETS = {
  pokkaConfig: { local: 'pokka/config.json', remote: `${POKKA}/config.json` },
  pokkaTokenizer: { local: 'pokka/tokenizer-v5.json', remote: `${POKKA}/tokenizer-v5.json` },
  pokkaWeights: { local: 'pokka/model.safetensors', remote: `${POKKA}/model.safetensors` },
  asrCode: { local: 'tinyasr/tinyasr.wasm', remote: `${TINYASR_CODE}/tinyasr.wasm` },
  asrModel: { local: 'tinyasr/fa.tzf.gz', remote: `${TINYASR}/fa.tzf.gz` },
  asrVoiceActivity: { local: 'tinyasr/silero_vad.onnx.gz', remote: `${TINYASR}/silero_vad.onnx.gz` },
} as const

export type AssetName = keyof typeof ASSETS

const CACHE = 'ghessesaz-models-v1'

const isFile = (response: Response) => response.ok && !response.headers.get('content-type')?.includes('text/html')

async function read(response: Response, onBytes?: (got: number, total: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  const total = Number(response.headers.get('content-length') ?? 0)
  if (!response.body || !onBytes || !total) return new Uint8Array(await response.arrayBuffer())
  let bytes = new Uint8Array(total)
  let got = 0
  for (const reader = response.body.getReader(); ; ) {
    const { done, value } = await reader.read()
    if (done) break
    if (got + value.length > bytes.length) {
      // content-length counted compressed bytes
      const larger = new Uint8Array(Math.max(bytes.length * 2, got + value.length))
      larger.set(bytes)
      bytes = larger
    }
    bytes.set(value, got)
    got += value.length
    onBytes(got, Math.max(total, got))
  }
  return bytes.subarray(0, got)
}

export async function loadAsset(name: AssetName, onProgress?: OnProgress): Promise<Uint8Array<ArrayBuffer>> {
  const { local, remote } = ASSETS[name]
  const report = onProgress && ((got: number, total: number) => onProgress(got / total, `${Math.round(got / 1e6)} / ${Math.round(total / 1e6)} MB`))
  const here = await fetch(`/models/${local}`).catch(() => undefined)
  if (here && isFile(here)) return read(here, report)
  const cache = await caches.open(CACHE)
  const kept = await cache.match(remote)
  if (kept) return read(kept, report)
  const response = await fetch(remote)
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${remote}`)
  const bytes = await read(response, report)
  await cache.put(remote, new Response(bytes, { headers: { 'content-length': String(bytes.length) } })).catch(() => undefined) // a full disk
  return bytes
}

export async function gunzip(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes // a server already unpacked it
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}
