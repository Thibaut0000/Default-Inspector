import { expect, it } from 'vitest'
import { inspectionsCsv } from './csv'
import type { Inspection } from './db'

it('escapes names and neutralises formulas', () => {
  const item = { createdAt: 0, objectName: 'Mug, "blue"', fileName: '=cmd()', score: 2.5, threshold: 2, engine: 'wasm', elapsedMs: 12.6 } as Inspection
  expect(inspectionsCsv([item]).split('\r\n')[1]).toBe(`1970-01-01T00:00:00.000Z,"Mug, ""blue""",'=cmd(),defect,2.5,2,wasm,13`)
})
