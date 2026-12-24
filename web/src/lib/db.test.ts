import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { clearInspections, deleteOldest, getInspection, isDefective, listInspections, listObjects, renameObject, saveInspection, saveObject, updateThreshold, type Inspection } from './db'

const item = (id: string, createdAt: number): Inspection => ({
  id, createdAt, objectId: 'pcb', objectName: 'PCB', fileName: `${id}.jpg`, image: new Blob(['x']), thumbnail: new Blob(['x']),
  width: 3, height: 2, score: 3, threshold: 2, defaultThreshold: 2, heatmap: Float32Array.of(1, 2), patchMap: Float32Array.of(3), isExample: false, engine: 'wasm', elapsedMs: 10,
})

describe('history storage', () => {
  beforeEach(clearInspections)

  it('lists newest first and keeps the heatmap', async () => {
    await saveInspection(item('a', 1))
    await saveInspection(item('b', 2))
    const list = await listInspections()
    expect(list.map((i) => i.id)).toEqual(['b', 'a'])
    expect([...list[0]!.heatmap]).toEqual([1, 2])
  })
  it('changes the verdict with the threshold', async () => {
    await saveInspection(item('a', 1))
    await updateThreshold('a', 4)
    await updateThreshold('gone', 4)
    expect(isDefective((await getInspection('a'))!)).toBe(false)
    expect(await listInspections()).toHaveLength(1)
  })
  it('deletes the oldest entries only', async () => {
    for (let i = 0; i < 5; i++) await saveInspection(item(`${i}`, i))
    expect(await deleteOldest(3)).toBe(3)
    expect((await listInspections()).map((i) => i.id)).toEqual(['4', '3'])
  })
})

it('renames a taught object without touching its bank', async () => {
  const bank = { data: new ArrayBuffer(8), patches: 1, dim: 4, threshold: 1 }
  await saveObject({ id: 'o', name: 'Mug', createdAt: 1, bank, photoCount: 5, thumbnail: new Blob(), aspect: 1.5 })
  await renameObject('o', 'Cup')
  const [object] = await listObjects()
  expect(object).toMatchObject({ name: 'Cup', bank: { patches: 1 } })
  expect(object!.bank.data.byteLength).toBe(8)
})
