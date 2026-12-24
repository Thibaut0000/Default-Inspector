/** 28 x 28 patch distances to the 224 x 224 map: bilinear (half-pixel centres), then a Gaussian blur. */
export function upsampleMap(patchMap: Float32Array, size = 224, sigma = 4): Float32Array {
  const from = Math.round(Math.sqrt(patchMap.length))
  const large = new Float32Array(size * size)
  const position = (i: number) => {
    const p = Math.min(from - 1, Math.max(0, ((i + 0.5) * from) / size - 0.5))
    const low = Math.min(from - 2, Math.floor(p))
    return [low, p - low] as const
  }
  for (let y = 0; y < size; y++) {
    const [y0, fy] = position(y)
    for (let x = 0; x < size; x++) {
      const [x0, fx] = position(x)
      const i = y0 * from + x0
      const top = patchMap[i]! * (1 - fx) + patchMap[i + 1]! * fx
      const bottom = patchMap[i + from]! * (1 - fx) + patchMap[i + from + 1]! * fx
      large[y * size + x] = top * (1 - fy) + bottom * fy
    }
  }
  const radius = Math.round(4 * sigma)
  const kernel = Array.from({ length: 2 * radius + 1 }, (_, i) => Math.exp(-((i - radius) ** 2) / (2 * sigma * sigma)))
  const total = kernel.reduce((a, b) => a + b)
  const reflect = (i: number) => (i < 0 ? -i - 1 : i >= size ? 2 * size - i - 1 : i)
  const blur = (source: Float32Array, step: number, line: number) => {
    const out = new Float32Array(size * size)
    for (let a = 0; a < size; a++)
      for (let b = 0; b < size; b++) {
        let sum = 0
        for (let k = -radius; k <= radius; k++) sum += kernel[k + radius]! * source[a * line + reflect(b + k) * step]!
        out[a * line + b * step] = sum / total
      }
    return out
  }
  return blur(blur(large, 1, size), size, 1)
}
