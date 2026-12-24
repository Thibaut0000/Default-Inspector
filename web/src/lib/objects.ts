import { useCallback, useEffect, useMemo, useState } from 'react'
import type { MemoryBank } from '../inference/types'
import { useI18n } from '../i18n'
import { listObjects, type TaughtObject } from './db'
import { loadBank, useManifest, type Sample } from './manifest'

export interface InspectableObject {
  id: string
  name: string
  taught: boolean
  samples: Sample[]
  /** Known for taught objects; read from an example otherwise. */
  aspect: number | null
  bank(): Promise<MemoryBank>
}

/**
 * The object asked for in the address. While some objects are still loading, an unknown one stays undecided:
 * falling back too early would judge the photo with the wrong object.
 */
export function chooseObject<T extends { id: string }>(objects: T[], asked: string | null, ready: boolean): T | undefined {
  const found = objects.find((o) => o.id === asked)
  return found ?? (ready || asked === null ? objects[0] : undefined)
}

export function useTaughtObjects() {
  const [objects, setObjects] = useState<TaughtObject[] | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const reload = useCallback(
    () =>
      listObjects().then(setObjects, () => {
        setObjects([])
        setUnavailable(true)
      }),
    [],
  )
  useEffect(() => void reload(), [reload])
  return { objects, unavailable, reload }
}

export function useObjects() {
  const manifest = useManifest()
  const { objects: taught } = useTaughtObjects()
  const { pick } = useI18n()
  const objects = useMemo<InspectableObject[]>(() => {
    const provided = manifest.status === 'ready' ? manifest.manifest.objects : []
    return [
      ...provided.map((o) => ({ id: o.id, name: pick(o.name), taught: false, samples: o.samples, aspect: null, bank: () => loadBank(o) })),
      ...(taught ?? []).map((o) => ({ id: o.id, name: o.name, taught: true, samples: [], aspect: o.aspect, bank: () => Promise.resolve(o.bank) })),
    ]
  }, [manifest, taught, pick])
  return { objects, ready: manifest.status !== 'loading' && taught !== null, manifestFailed: manifest.status === 'error' }
}
