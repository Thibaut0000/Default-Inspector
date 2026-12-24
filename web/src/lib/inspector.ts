import type { Inspector, InspectorErrorCode, Progress } from '../inference/types'

export function engineErrorCode(error: unknown): InspectorErrorCode {
  const code = (error as { code?: unknown } | null)?.code
  return code === 'network' || code === 'decode' || code === 'unsupported' ? code : 'runtime'
}

let current: Promise<Inspector> | null = null
let progress: Progress | null = null
const listeners = new Set<(p: Progress) => void>()

async function create(): Promise<Inspector> {
  const { createInspector } = await import('../inference')
  const inspector = createInspector()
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
export function loadInspector(onProgress?: (p: Progress) => void): Promise<Inspector> {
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
