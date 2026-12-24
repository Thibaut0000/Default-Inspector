/** Conversions written by hand: `Float16Array` is still missing from some current browsers. */

const scratch = new DataView(new ArrayBuffer(4))

const FROM_FLOAT16 = Float32Array.from({ length: 65536 }, (_, bits) => {
  const sign = bits & 0x8000 ? -1 : 1
  const exponent = (bits >> 10) & 0x1f
  const fraction = bits & 0x3ff
  if (exponent === 0) return sign * fraction * 2 ** -24
  if (exponent === 31) return fraction ? NaN : sign * Infinity
  return sign * (1 + fraction / 1024) * 2 ** (exponent - 15)
})

export function decodeFloat16(data: ArrayBuffer): Float32Array<ArrayBuffer> {
  const bits = new Uint16Array(data)
  const values = new Float32Array(bits.length)
  for (let i = 0; i < bits.length; i++) values[i] = FROM_FLOAT16[bits[i]!]!
  return values
}

/** Rounds to nearest, ties to even, like numpy. */
export function toFloat16Bits(value: number): number {
  scratch.setFloat32(0, value)
  const bits = scratch.getUint32(0)
  const sign = (bits >>> 16) & 0x8000
  const magnitude = Math.abs(value)
  if (Number.isNaN(value)) return 0x7e00
  if (magnitude >= 65520) return sign | 0x7c00
  // Below 2^-14 the format is fixed-point, in steps of 2^-24. Above, a step is 1/1024 of the octave.
  const exponent = Math.max(-14, ((bits >>> 23) & 0xff) - 127)
  const steps = magnitude / 2 ** (exponent - 10)
  let rounded = Math.floor(steps)
  const rest = steps - rounded
  if (rest > 0.5 || (rest === 0.5 && rounded % 2 === 1)) rounded++
  return sign | (rounded < 1024 ? rounded : ((exponent + 14) << 10) + rounded)
}

export function encodeFloat16(values: Float32Array): ArrayBuffer {
  const bits = new Uint16Array(values.length)
  for (let i = 0; i < values.length; i++) bits[i] = toFloat16Bits(values[i]!)
  return bits.buffer
}
