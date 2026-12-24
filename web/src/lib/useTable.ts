import { useCallback, useEffect, useRef, useState } from 'react'
import type { Inspection as Analysis, InspectorErrorCode } from '../inference/types'
import { deleteOldest, isQuotaError, saveInspection, updateThreshold, type Inspection } from './db'
import { prepareFile, prepareSource, type FileProblem, type PreparedImage } from './images'
import { engineErrorCode, enqueue, loadInspector } from './inspector'
import type { InspectableObject } from './objects'

export interface TableItem {
  id: string
  name: string
  prepared: PreparedImage
  status: 'queued' | 'running' | 'done' | 'failed'
  error?: InspectorErrorCode
  inspection?: Inspection
  /** True until the photo has been left once: the beam reveals a result a single time. */
  fresh: boolean
  isSample: boolean
}

export interface Problem {
  id: string
  file: string
  kind: FileProblem
}

export type StorageProblem = 'quota' | 'storage' | null

/** Photos currently on the light table, their queue, and their copy in the history. */
export function useTable() {
  const [items, setItems] = useState<TableItem[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [problems, setProblems] = useState<Problem[]>([])
  const [storage, setStorage] = useState<StorageProblem>(null)
  const sources = useRef(new Map<string, Blob>())
  const runs = useRef(new Map<string, number>())
  const unsaved = useRef<Inspection[]>([])
  const timers = useRef(new Map<string, { timer: number; flush: () => void }>())
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    const pending = timers.current
    return () => {
      mounted.current = false
      for (const { timer, flush } of pending.values()) {
        clearTimeout(timer)
        flush()
      }
      pending.clear()
    }
  }, [])

  const patch = useCallback((id: string, change: Partial<TableItem>) => {
    setItems((all) => all.map((item) => (item.id === id ? { ...item, ...change } : item)))
  }, [])

  const store = useCallback(async (inspection: Inspection) => {
    try {
      await saveInspection(inspection)
    } catch (error) {
      if (isQuotaError(error)) unsaved.current.push(inspection)
      setStorage(isQuotaError(error) ? 'quota' : 'storage')
    }
  }, [])

  const run = useCallback(
    async (id: string, name: string, prepared: PreparedImage, object: InspectableObject, isExample: boolean) => {
      const source = sources.current.get(id)
      if (!source) return
      const token = (runs.current.get(id) ?? 0) + 1
      runs.current.set(id, token)
      // A photo removed, or sent again with another object, drops its earlier run.
      const current = () => mounted.current && runs.current.get(id) === token
      patch(id, { status: 'queued', error: undefined, inspection: undefined, fresh: true })
      try {
        await enqueue(async () => {
          if (!current()) return
          const [inspector, bank] = await Promise.all([loadInspector(), object.bank()])
          if (!current()) return
          patch(id, { status: 'running' })
          const start = performance.now()
          const result = await inspector.inspect(source, bank)
          const elapsedMs = performance.now() - start
          if (!current()) return
          const inspection = toInspection(name, prepared, object, result, elapsedMs, isExample)
          patch(id, { status: 'done', inspection })
          await store(inspection)
        })
      } catch (error) {
        if (current()) patch(id, { status: 'failed', error: engineErrorCode(error) })
      }
    },
    [patch, store],
  )

  const add = useCallback(
    async (files: { blob: Blob; name: string }[], object: InspectableObject, isSample = false) => {
      let first = true
      for (const { blob, name } of files) {
        const id = crypto.randomUUID()
        const prepared = await prepareFile(blob).catch(() => 'damaged' as const)
        if (!mounted.current) return
        if (typeof prepared === 'string') {
          setProblems((all) => [...all, { id, file: name, kind: prepared }])
          continue
        }
        sources.current.set(id, blob)
        setItems((all) => [...all, { id, name, prepared, status: 'queued', fresh: true, isSample }])
        if (first) setSelectedId(id)
        first = false
        void run(id, name, prepared, object, isSample)
      }
    },
    [run],
  )

  /** Adds a camera frame that has already been analysed. */
  const addAnalysed = useCallback(
    async (canvas: HTMLCanvasElement, name: string, object: InspectableObject, result: Analysis, elapsedMs: number, threshold: number) => {
      const prepared = await prepareSource(canvas, canvas.width, canvas.height)
      const id = crypto.randomUUID()
      sources.current.set(id, prepared.image)
      const inspection = { ...toInspection(name, prepared, object, result, elapsedMs, false), threshold }
      setItems((all) => [...all, { id, name, prepared, status: 'done', inspection, fresh: false, isSample: false }])
      setSelectedId(id)
      await store(inspection)
    },
    [store],
  )

  const select = useCallback((id: string | null) => {
    setSelectedId(id)
    setItems((all) => all.map((item) => (item.id !== id && item.inspection && item.fresh ? { ...item, fresh: false } : item)))
  }, [])

  const remove = useCallback((id: string) => {
    sources.current.delete(id)
    runs.current.delete(id)
    setItems((all) => {
      const index = all.findIndex((item) => item.id === id)
      const rest = all.filter((item) => item.id !== id)
      setSelectedId((selected) => (selected === id ? (rest[Math.min(index, rest.length - 1)]?.id ?? null) : selected))
      return rest
    })
  }, [])

  const setThreshold = useCallback((item: TableItem, threshold: number) => {
    if (!item.inspection) return
    const inspection = { ...item.inspection, threshold }
    patch(item.id, { inspection })
    unsaved.current = unsaved.current.map((u) => (u.id === inspection.id ? inspection : u))
    const previous = timers.current.get(inspection.id)
    if (previous) clearTimeout(previous.timer)
    const flush = () => {
      timers.current.delete(inspection.id)
      updateThreshold(inspection.id, threshold).catch(() => undefined)
    }
    timers.current.set(inspection.id, { flush, timer: window.setTimeout(flush, 250) })
  }, [patch])

  const freeSpace = useCallback(async (count: number) => {
    setStorage(null)
    await deleteOldest(count).catch(() => 0)
    const waiting = unsaved.current
    unsaved.current = []
    for (const inspection of waiting) await store(inspection)
  }, [store])

  return {
    items,
    selected: items.find((item) => item.id === selectedId) ?? null,
    select,
    add,
    addAnalysed,
    run: (item: TableItem, object: InspectableObject) => run(item.id, item.name, item.prepared, object, item.isSample),
    remove,
    setThreshold,
    problems,
    dismissProblem: (id: string) => setProblems((all) => all.filter((p) => p.id !== id)),
    storage,
    dismissStorage: () => setStorage(null),
    freeSpace,
  }
}

function toInspection(name: string, prepared: PreparedImage, object: InspectableObject, result: Analysis, elapsedMs: number, isExample: boolean): Inspection {
  return {
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    objectId: object.id,
    objectName: object.name,
    fileName: name,
    ...prepared,
    score: result.score,
    threshold: result.threshold,
    defaultThreshold: result.threshold,
    heatmap: result.heatmap,
    patchMap: result.patchMap,
    isExample,
    engine: result.engine,
    elapsedMs,
  }
}
