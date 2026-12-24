import { HEATMAP_SIZE, type Bank, type Inspector, type InspectResult } from '../inference-types'

/**
 * Interface-development stand-in: NOT a model. It places a blob from a hash of the input.
 * The site shows a permanent banner while it is active.
 */
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function seedOf(input: Blob | ImageData | ImageBitmap): Promise<number> {
  if (!(input instanceof Blob)) return input.width * 31 + input.height + Math.floor(performance.now() / 700)
  const bytes = new Uint8Array(await input.arrayBuffer())
  let hash = 7
  for (let i = 0; i < bytes.length; i += 97) hash = (hash * 31 + bytes[i]!) >>> 0
  return hash
}

function blob(size: number, seed: number, peak: number): Float32Array {
  const out = new Float32Array(size * size)
  const cx = 0.25 + (seed % 100) / 200
  const cy = 0.25 + ((seed >> 7) % 100) / 200
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const d2 = ((x / size - cx) * 1.4) ** 2 + (y / size - cy) ** 2
      const texture = 0.12 * Math.sin((x / size) * 23 + seed) * Math.cos((y / size) * 19)
      out[y * size + x] = 1.1 + texture + (peak - 1.1) * Math.exp(-d2 / 0.008)
    }
  return out
}

export function createInspector(): Inspector {
  return {
    async load(onProgress) {
      const totalBytes = 11_200_000
      for (let i = 1; i <= 10; i++) {
        await wait(60)
        onProgress?.({ loadedBytes: (totalBytes * i) / 10, totalBytes })
      }
    },
    async inspect(input, bank: Bank): Promise<InspectResult> {
      const seed = await seedOf(input)
      await wait(350)
      const defective = seed % 2 === 0
      const peak = bank.threshold * (defective ? 1.5 : 0.8)
      const patchMap = blob(28, seed, peak)
      return {
        score: Math.max(...patchMap),
        threshold: bank.threshold,
        defective: Math.max(...patchMap) > bank.threshold,
        patchMap,
        heatmap: blob(HEATMAP_SIZE, seed, peak),
        engine: 'wasm',
        timings: { total: 350 },
      }
    },
    async learn(photos, onProgress) {
      for (let done = 1; done <= photos.length; done++) {
        await wait(120)
        onProgress?.({ done, total: photos.length })
      }
      const bank = { data: new ArrayBuffer(384 * 2 * 8), patches: 8, dim: 384, threshold: 2.4 }
      return { bank, threshold: 2.4, scores: photos.map((_, i) => 1.8 + (i % 5) * 0.1), warnings: [{ index: 0, kind: 'blurry' }] }
    },
    dispose() {},
  }
}
