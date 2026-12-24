import type { InferenceSession } from 'onnxruntime-web'
import { type Asset, EXTRACTOR, NEAREST, RUNTIME } from './assets'
import { decodeFloat16 } from './float16'
import { GRID } from './upsample'
import { INPUT_SIZE, toPlanes } from './image'
import { type Engine, InspectorError, type MemoryBank, type Progress } from './types'

type Runtime = typeof import('onnxruntime-web/wasm')
type Floats = Float32Array<ArrayBuffer>

export const PATCHES = GRID * GRID

/** Reference patches, ready to be searched. */
export interface SearchBank {
  values: Floats
  /** -|row|^2 / 2, the part of the squared distance that does not depend on the photo. */
  bias: Floats
  dim: number
}

export interface Neighbours {
  distances: Floats
  indices: Uint32Array<ArrayBuffer>
}

export function toSearchBank(values: Floats, dim: number): SearchBank {
  const bias = new Float32Array(values.length / dim)
  for (let row = 0; row < bias.length; row++) {
    let sum = 0
    for (let i = row * dim; i < (row + 1) * dim; i++) sum += values[i]! * values[i]!
    bias[row] = -sum / 2
  }
  return { values, bias, dim }
}

export function openBank(bank: MemoryBank): SearchBank {
  if (bank.data.byteLength !== bank.patches * bank.dim * 2) {
    throw new InspectorError('runtime', 'The memory bank is incomplete.')
  }
  return toSearchBank(decodeFloat16(bank.data), bank.dim)
}

async function download(asset: Asset, onBytes: (count: number) => void): Promise<Uint8Array> {
  try {
    const response = await fetch(asset.url)
    if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`)
    const chunks: Uint8Array[] = []
    let length = 0
    const reader = response.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      length += value.length
      onBytes(value.length)
    }
    const data = new Uint8Array(length)
    let offset = 0
    for (const chunk of chunks) {
      data.set(chunk, offset)
      offset += chunk.length
    }
    return data
  } catch (cause) {
    throw new InspectorError('network', `Could not download ${asset.url}.`, { cause })
  }
}

async function hasGpu(): Promise<boolean> {
  try {
    const adapter = await navigator.gpu?.requestAdapter()
    return Boolean(adapter && !adapter.info.isFallbackAdapter)
  } catch {
    return false
  }
}

/** The two ONNX graphs, running on one engine. */
export class Model {
  private constructor(
    readonly engine: Engine,
    private readonly runtime: Runtime,
    private readonly extractor: InferenceSession,
    private readonly searcher: InferenceSession,
  ) {}

  /** Uses WebGPU when there is a real GPU, and falls back to WebAssembly if it fails to start. */
  static async load(onProgress: (progress: Progress) => void, forced?: Engine): Promise<Model> {
    if (typeof WebAssembly !== 'object') {
      throw new InspectorError('unsupported', 'This browser does not support WebAssembly.')
    }
    const engine = forced ?? ((await hasGpu()) ? 'webgpu' : 'wasm')
    try {
      return await Model.start(engine, onProgress)
    } catch (error) {
      const canFallBack = engine === 'webgpu' && !forced
      if (!canFallBack || (error instanceof InspectorError && error.code === 'network')) throw error
      return Model.start('wasm', onProgress)
    }
  }

  private static async start(
    engine: Engine,
    onProgress: (progress: Progress) => void,
  ): Promise<Model> {
    const assets = [EXTRACTOR, NEAREST, RUNTIME[engine]]
    const totalBytes = assets.reduce((sum, asset) => sum + asset.bytes, 0)
    let loadedBytes = 0
    const onBytes = (count: number) => {
      loadedBytes += count
      onProgress({ loadedBytes: Math.min(loadedBytes, totalBytes), totalBytes })
    }
    const [extractor, searcher, wasm] = await Promise.all([
      download(EXTRACTOR, onBytes),
      download(NEAREST, onBytes),
      download(RUNTIME[engine], onBytes),
    ])

    const runtime: Runtime =
      engine === 'webgpu'
        ? await import('onnxruntime-web/webgpu')
        : await import('onnxruntime-web/wasm')
    runtime.env.wasm.wasmBinary = wasm
    // Threads need a cross-origin isolated page. More than 4 brings little on this model.
    runtime.env.wasm.numThreads = self.crossOriginIsolated
      ? Math.min(4, navigator.hardwareConcurrency || 1)
      : 1
    const options: InferenceSession.SessionOptions = { executionProviders: [engine] }
    const model = new Model(
      engine,
      runtime,
      await runtime.InferenceSession.create(extractor, options),
      await runtime.InferenceSession.create(searcher, options),
    )
    // The first run compiles shaders and allocates memory. Do it now rather than on a real photo.
    const patches = await model.extract(new Uint8Array(INPUT_SIZE * INPUT_SIZE * 3))
    await model.search(patches, toSearchBank(patches, patches.length / PATCHES))
    return model
  }

  /** Features of the 784 patches of a 224x224 RGB image, row by row. */
  async extract(rgb: Uint8Array): Promise<Floats> {
    const image = new this.runtime.Tensor('float32', toPlanes(rgb), [1, 3, INPUT_SIZE, INPUT_SIZE])
    const { patches } = await this.extractor.run({ image })
    return (await patches!.getData()) as Floats
  }

  /** Nearest row of the bank for each of the 784 patches. */
  async search(patches: Floats, bank: SearchBank): Promise<Neighbours> {
    const { Tensor } = this.runtime
    const { dim, values, bias } = bank
    const { index } = await this.searcher.run({
      patches: new Tensor('float32', patches, [PATCHES, dim]),
      bank: new Tensor('float32', values, [bias.length, dim]),
      bias: new Tensor('float32', bias, [bias.length]),
    })
    const indices = Uint32Array.from((await index!.getData()) as Int32Array)
    // The graph only ranks the rows. Subtracting the vectors is exact even when they nearly match.
    const distances = new Float32Array(PATCHES)
    for (let patch = 0; patch < PATCHES; patch++) {
      const row = indices[patch]! * dim
      let sum = 0
      for (let i = 0; i < dim; i++) sum += (patches[patch * dim + i]! - values[row + i]!) ** 2
      distances[patch] = Math.sqrt(sum)
    }
    return { distances, indices }
  }
}
