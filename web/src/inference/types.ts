export type Engine = 'webgpu' | 'wasm'

export interface Progress {
  loadedBytes: number
  totalBytes: number
}

/** Everything needed to recognise one object. Plain data, so it can be stored in IndexedDB. */
export interface MemoryBank {
  /** `patches` rows of `dim` little-endian float16 values. */
  data: ArrayBuffer
  patches: number
  dim: number
  /** An image scoring above this is defective. */
  threshold: number
}

export type ImageSource = Blob | ImageBitmap | ImageData

export interface Timings {
  /** Decoding and resizing, in ms. */
  preprocess: number
  /** Patch features, in ms. */
  extract: number
  /** Nearest neighbour search, in ms. */
  search: number
  total: number
}

export interface Inspection {
  /** Largest patch distance. */
  score: number
  threshold: number
  defective: boolean
  /** Distance of each of the 28x28 patches to the bank, row by row. */
  patchMap: Float32Array<ArrayBuffer>
  /** The same distances upsampled and smoothed to 224x224. Raw distances, not normalised. */
  heatmap: Float32Array<ArrayBuffer>
  /** Row of the bank nearest to each patch. */
  nearest: Uint32Array<ArrayBuffer>
  engine: Engine
  timings: Timings
}

export interface PhotoWarning {
  index: number
  /** `duplicate`: nearly the same picture as an earlier one, so it teaches nothing. */
  kind: 'blurry' | 'dark' | 'duplicate' | 'outlier'
}

export interface LearnedObject {
  bank: MemoryBank
  threshold: number
  /** Leave-one-out score of each photo, in input order. Null for copies, which are left out. */
  scores: (number | null)[]
  warnings: PhotoWarning[]
}

export interface LearnProgress {
  done: number
  total: number
}

export type InspectorErrorCode = 'network' | 'decode' | 'unsupported' | 'runtime'

export class InspectorError extends Error {
  readonly code: InspectorErrorCode

  constructor(code: InspectorErrorCode, message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'InspectorError'
    this.code = code
  }
}

export interface Inspector {
  /** Downloads the model and starts the engine. Safe to call several times. */
  load(onProgress?: (progress: Progress) => void): Promise<Engine>
  inspect(image: ImageSource, bank: MemoryBank): Promise<Inspection>
  /** Builds a bank from 5 to 30 photos of a defect-free object. */
  learn(images: ImageSource[], onProgress?: (progress: LearnProgress) => void): Promise<LearnedObject>
  /** Stops the worker. Pending calls are rejected. */
  dispose(): void
}
