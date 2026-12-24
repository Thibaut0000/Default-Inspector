import { expect, it } from 'vitest'
import { chooseObject } from './objects'

const [pcb, mug] = [{ id: 'pcb' }, { id: 'mug' }]

it('waits for a taught object instead of judging with the default one', () => {
  expect(chooseObject([pcb], 'mug', false)).toBeUndefined()
  expect(chooseObject([pcb, mug], 'mug', false)).toBe(mug)
  expect(chooseObject([pcb], 'deleted', true)).toBe(pcb)
  expect(chooseObject([pcb], null, false)).toBe(pcb)
  expect(chooseObject([], null, true)).toBeUndefined()
})
