import type { EngineErrorCode, Inspector, LoadProgress } from '../inference-types'

type EngineModule = { createInspector: () => Inspector }

// Both are optional modules: the real engine is written in its own folder, the fake one exists only for
// interface work (VITE_FAKE_ENGINE=1) and is dropped from normal builds.
const realEngine = import.meta.glob<EngineModule>('../inference/index.ts')
export const FAKE_ENGINE = import.meta.env.VITE_FAKE_ENGINE === '1'

export class EngineError extends Error {
  code: EngineErrorCode
  constructor(code: EngineErrorCode, message: string = code) {
    super(message)
    this.code = code
  }
}

export function engineErrorCode(error: unknown): EngineErrorCode {
  const code = (error as { code?: unknown } | null)?.code
  return code === 'network' || code === 'decode' || code === 'unsupported' ? code : 'runtime'
}

let current: Promise<Inspector> | null = null
let progress: LoadProgress | null = null
const listeners = new Set<(p: LoadProgress) => void>()

async function create(): Promise<Inspector> {
  let engine: EngineModule | undefined
  if (FAKE_ENGINE) engine = await import('../dev/fakeInspector')
  else engine = await realEngine['../inference/index.ts']?.()
  if (!engine) throw new EngineError('runtime', 'Inference engine missing from this build')
  const inspector = engine.createInspector()
  try {
    await inspector.load((p) => {
      progress = p
      for (const listener of listeners) listener(p)
    })
  } catch (error) {
    inspector.dispose()
    throw error
  }
  return inspector
}

/** Loads the model once per visit. A failed load can be retried by calling again. */
export function loadInspector(onProgress?: (p: LoadProgress) => void): Promise<Inspector> {
  if (onProgress) {
    listeners.add(onProgress)
    if (progress) onProgress(progress)
  }
  current ??= create().catch((error: unknown) => {
    current = null
    progress = null
    throw error
  })
  const pending = current
  if (onProgress) {
    const stop = () => listeners.delete(onProgress)
    pending.then(stop, stop)
  }
  return pending
}

let tail: Promise<unknown> = Promise.resolve()

/** Runs engine calls one at a time, in order. */
export function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = tail.then(job, job)
  tail = run.catch(() => undefined)
  return run
}
