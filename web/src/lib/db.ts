import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Engine, MemoryBank } from '../inference/types'

export interface Inspection {
  id: string
  createdAt: number
  objectId: string
  objectName: string
  fileName: string
  /** Display copy, 1600 px at most. */
  image: Blob
  thumbnail: Blob
  width: number
  height: number
  score: number
  /** Threshold in force when the verdict was last read, after any manual change. */
  threshold: number
  defaultThreshold: number
  heatmap: Float32Array
  /** 28 x 28 raw distances: the outline follows them. */
  patchMap: Float32Array
  /** A provided example rather than the visitor's own photo. */
  isExample: boolean
  engine: Engine
  elapsedMs: number
}

export interface TaughtObject {
  id: string
  name: string
  createdAt: number
  bank: MemoryBank
  photoCount: number
  thumbnail: Blob
  /** Width / height of the photos, used for the camera guide. */
  aspect: number
}

interface Schema extends DBSchema {
  inspections: { key: string; value: Inspection; indexes: { createdAt: number } }
  objects: { key: string; value: TaughtObject }
}

let connection: Promise<IDBPDatabase<Schema>> | null = null

function database(): Promise<IDBPDatabase<Schema>> {
  connection ??= openDB<Schema>('inspector', 2, {
    upgrade(db, from) {
      // Version 1 was never published. Its entries lack the distances that the outline needs.
      if (from === 1) db.deleteObjectStore('inspections')
      db.createObjectStore('inspections', { keyPath: 'id' }).createIndex('createdAt', 'createdAt')
      if (from < 1) db.createObjectStore('objects', { keyPath: 'id' })
    },
    terminated() {
      connection = null
    },
  }).catch((error: unknown) => {
    connection = null
    throw error
  })
  return connection
}

export const isDefective = (item: Pick<Inspection, 'score' | 'threshold'>) => item.score > item.threshold

export async function listInspections(): Promise<Inspection[]> {
  return (await (await database()).getAllFromIndex('inspections', 'createdAt')).reverse()
}

export async function getInspection(id: string): Promise<Inspection | undefined> {
  return (await database()).get('inspections', id)
}

export async function saveInspection(item: Inspection): Promise<void> {
  await (await database()).put('inspections', item)
}

/** Records a manual threshold change. Does nothing if the entry was deleted meanwhile. */
export async function updateThreshold(id: string, threshold: number): Promise<void> {
  const tx = (await database()).transaction('inspections', 'readwrite')
  const item = await tx.store.get(id)
  if (item) await tx.store.put({ ...item, threshold })
  await tx.done
}

export async function deleteInspection(id: string): Promise<void> {
  await (await database()).delete('inspections', id)
}

export async function clearInspections(): Promise<void> {
  await (await database()).clear('inspections')
}

export async function deleteOldest(count: number): Promise<number> {
  const tx = (await database()).transaction('inspections', 'readwrite')
  let deleted = 0
  let cursor = await tx.store.index('createdAt').openCursor()
  while (cursor && deleted < count) {
    await cursor.delete()
    deleted++
    cursor = await cursor.continue()
  }
  await tx.done
  return deleted
}

export async function listObjects(): Promise<TaughtObject[]> {
  return (await (await database()).getAll('objects')).sort((a, b) => a.createdAt - b.createdAt)
}

export async function saveObject(object: TaughtObject): Promise<void> {
  await (await database()).put('objects', object)
}

export async function renameObject(id: string, name: string): Promise<void> {
  const tx = (await database()).transaction('objects', 'readwrite')
  const object = await tx.store.get(id)
  if (object) await tx.store.put({ ...object, name })
  await tx.done
}

export async function deleteObject(id: string): Promise<void> {
  await (await database()).delete('objects', id)
}

export const isQuotaError = (error: unknown) => (error as { name?: string } | null)?.name === 'QuotaExceededError'

/** Share of the browser's allowance in use, or null when the browser does not say. */
export async function storageUse(): Promise<number | null> {
  const estimate = await navigator.storage?.estimate?.().catch(() => null)
  return estimate?.quota ? (estimate.usage ?? 0) / estimate.quota : null
}
