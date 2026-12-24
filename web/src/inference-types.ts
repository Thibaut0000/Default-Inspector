/** Contract between the pages and the engine in src/inference. */

export interface Bank {
  /** float16 little-endian, row-major [patches, dim], no header. */
  data: ArrayBuffer
  patches: number
  dim: number
  threshold: number
}

export type Engine = 'webgpu' | 'wasm'

export interface InspectResult {
  score: number
  threshold: number
  defective: boolean
  /** 28 x 28 nearest-neighbour distances, row by row. */
  patchMap: Float32Array
  /** 224 x 224 smoothed distances, same unit as the threshold. */
  heatmap: Float32Array
  engine: Engine
  /** Milliseconds. */
  timings: Record<string, number>
}

export type LearnWarningKind = 'blurry' | 'dark' | 'outlier'

export interface LearnResult {
  bank: Bank
  threshold: number
  /** Leave-one-out score of each photo. */
  scores: number[]
  warnings: { index: number; kind: LearnWarningKind }[]
}

export interface LoadProgress {
  loadedBytes: number
  totalBytes: number
}

export type InspectInput = Blob | ImageData | ImageBitmap

export interface Inspector {
  load(onProgress?: (p: LoadProgress) => void): Promise<void>
  inspect(input: InspectInput, bank: Bank): Promise<InspectResult>
  learn(photos: Blob[], onProgress?: (p: { done: number; total: number }) => void): Promise<LearnResult>
  dispose(): void
}

/** Rejections carry one of these in `error.code`. */
export type EngineErrorCode = 'network' | 'decode' | 'unsupported' | 'runtime'

export const HEATMAP_SIZE = 224
