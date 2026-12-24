/** Turns patch distances into a displayable map. No dependency, so any page can use it. */

export const GRID = 28
export const MAP_SIZE = 224
const SIGMA = 4

/** Each output pixel as a weighted sum of the 28 cells of a line: bilinear upsampling, then blur. */
const LINE_WEIGHTS = lineWeights()

function lineWeights(): Float64Array {
  const upsampled = new Float64Array(MAP_SIZE * GRID)
  for (let pixel = 0; pixel < MAP_SIZE; pixel++) {
    const position = Math.min(GRID - 1, Math.max(0, ((pixel + 0.5) * GRID) / MAP_SIZE - 0.5))
    const cell = Math.floor(position)
    const next = Math.min(GRID - 1, cell + 1)
    upsampled[pixel * GRID + cell]! += 1 - (position - cell)
    upsampled[pixel * GRID + next]! += position - cell
  }

  const radius = Math.floor(4 * SIGMA + 0.5)
  const kernel = Array.from({ length: 2 * radius + 1 }, (_, i) =>
    Math.exp(-0.5 * ((i - radius) / SIGMA) ** 2),
  )
  const total = kernel.reduce((a, b) => a + b)
  const blurred = new Float64Array(MAP_SIZE * GRID)
  for (let pixel = 0; pixel < MAP_SIZE; pixel++) {
    for (let i = 0; i < kernel.length; i++) {
      const source = Math.min(MAP_SIZE - 1, Math.max(0, pixel + i - radius)) // repeat the border
      for (let cell = 0; cell < GRID; cell++) {
        blurred[pixel * GRID + cell]! += (kernel[i]! / total) * upsampled[source * GRID + cell]!
      }
    }
  }
  return blurred
}

/** 28x28 patch distances to a smooth 224x224 map, matching `heatmap` in ml/inspector/patchcore.py. */
export function toHeatmap(patchMap: Float32Array): Float32Array<ArrayBuffer> {
  const rows = new Float64Array(GRID * MAP_SIZE)
  for (let row = 0; row < GRID; row++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      let sum = 0
      for (let cell = 0; cell < GRID; cell++) {
        sum += LINE_WEIGHTS[x * GRID + cell]! * patchMap[row * GRID + cell]!
      }
      rows[row * MAP_SIZE + x] = sum
    }
  }
  const output = new Float32Array(MAP_SIZE * MAP_SIZE)
  for (let y = 0; y < MAP_SIZE; y++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      let sum = 0
      for (let cell = 0; cell < GRID; cell++) {
        sum += LINE_WEIGHTS[y * GRID + cell]! * rows[cell * MAP_SIZE + x]!
      }
      output[y * MAP_SIZE + x] = sum
    }
  }
  return output
}
