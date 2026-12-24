import { expect, it } from 'vitest'
import { decodeFloat16, encodeFloat16 } from './float16'

it('round-trips every finite float16', () => {
  const bits = Uint16Array.from({ length: 65536 }, (_, i) => i).filter((b) => (b & 0x7c00) !== 0x7c00)
  expect(new Uint16Array(encodeFloat16(decodeFloat16(bits.buffer)))).toEqual(bits)
})

it('rounds to nearest, ties to even', () => {
  const step = 2 ** -10
  const values = [1 + step / 2, 1 + 1.5 * step, 1 + 0.6 * step, 2 - step / 4, 1e-9, 1e6]
  const rounded = [...decodeFloat16(encodeFloat16(Float32Array.from(values)))]
  expect(rounded).toEqual([1, 1 + 2 * step, 1 + step, 2, 0, Infinity])
})
