import type {
  Engine,
  ImageSource,
  Inspection,
  InspectorErrorCode,
  LearnedObject,
  LearnProgress,
  MemoryBank,
  Progress,
} from './types'

/** Messages from the page to the worker. */
export type Request =
  | { type: 'load'; engine?: Engine }
  /** `bank` is left out when it is the same as in the previous request. */
  | { type: 'inspect'; image: ImageSource; bank?: MemoryBank }
  | { type: 'learn'; images: ImageSource[] }

export interface Results {
  load: Engine
  inspect: Inspection
  learn: LearnedObject
}

/** Messages from the worker to the page. */
export type Response =
  | { id: number; type: 'progress'; progress: Progress | LearnProgress }
  | { id: number; type: 'result'; result: Results[keyof Results] }
  | { id: number; type: 'error'; code: InspectorErrorCode; message: string }
