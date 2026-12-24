import type { Request, Response, Results } from './protocol'
import {
  type Engine,
  type Inspector,
  InspectorError,
  type LearnProgress,
  type MemoryBank,
  type Progress,
} from './types'

export * from './types'

interface Pending {
  resolve: (result: never) => void
  reject: (error: InspectorError) => void
  onProgress?: (progress: never) => void
}

/**
 * Runs the model in a worker, so that the page never freezes. Photos are never sent anywhere.
 *
 * @param options.engine forces an engine instead of choosing the fastest available.
 */
export function createInspector(options: { engine?: Engine } = {}): Inspector {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const pending = new Map<number, Pending>()
  let nextId = 0
  let sentBank: MemoryBank | undefined
  let loading: Promise<Engine> | undefined
  const loadListeners = new Set<(progress: Progress) => void>()

  const rejectAll = (error: InspectorError) => {
    for (const { reject } of pending.values()) reject(error)
    pending.clear()
  }

  worker.addEventListener('message', ({ data }: MessageEvent<Response>) => {
    const call = pending.get(data.id)
    if (!call) return
    if (data.type === 'progress') {
      call.onProgress?.(data.progress as never)
      return
    }
    pending.delete(data.id)
    if (data.type === 'result') call.resolve(data.result as never)
    else call.reject(new InspectorError(data.code, data.message))
  })
  worker.addEventListener('error', (event) => {
    rejectAll(new InspectorError('runtime', event.message || 'The inspection worker crashed.'))
  })

  function call<T extends Request['type']>(
    request: Extract<Request, { type: T }>,
    onProgress?: Pending['onProgress'],
  ): Promise<Results[T]> {
    return new Promise((resolve, reject) => {
      const id = nextId++
      pending.set(id, { resolve, reject, onProgress })
      worker.postMessage({ id, request })
    })
  }

  return {
    load(onProgress) {
      if (onProgress) loadListeners.add(onProgress)
      loading ??= call<'load'>({ type: 'load', engine: options.engine }, (progress: Progress) => {
        for (const listener of loadListeners) listener(progress)
      }).catch((error: unknown) => {
        loading = undefined // lets the visitor try again
        throw error
      })
      return loading
    },
    async inspect(image, bank) {
      const known = sentBank === bank
      sentBank = bank
      try {
        return await call<'inspect'>({ type: 'inspect', image, bank: known ? undefined : bank })
      } catch (error) {
        sentBank = undefined // the worker may not have kept it
        throw error
      }
    },
    learn(images, onProgress?: (progress: LearnProgress) => void) {
      return call<'learn'>({ type: 'learn', images }, onProgress)
    },
    dispose() {
      worker.terminate()
      rejectAll(new InspectorError('runtime', 'The inspector was closed.'))
    },
  }
}
