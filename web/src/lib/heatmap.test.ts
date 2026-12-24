import { describe, expect, it } from 'vitest'
import { contourPath, inferno, outlineLevel, relativeHeat } from './heatmap'

const square = (size: number, inside: (x: number, y: number) => boolean) =>
  Float32Array.from({ length: size * size }, (_, i) => (inside(i % size, Math.floor(i / size)) ? 2 : 0))

/** Shoelace area of every closed loop, summed. */
function loops(path: string) {
  return path.split('Z').filter(Boolean).map((loop) => {
    const points = loop.slice(1).split('L').map((p) => p.split(' ').map(Number) as [number, number])
    return Math.abs(points.reduce((sum, [x, y], i) => {
      const [nx, ny] = points[(i + 1) % points.length]!
      return sum + x * ny - nx * y
    }, 0) / 2)
  })
}

describe('contourPath', () => {
  it('is empty when nothing reaches the level', () => {
    expect(contourPath(new Float32Array(64), 1)).toBe('')
  })
  it('closes one loop around a block', () => {
    const areas = loops(contourPath(square(10, (x, y) => x >= 3 && x < 7 && y >= 3 && y < 7), 1))
    expect(areas).toHaveLength(1)
    expect(areas[0]).toBeGreaterThan(14)
    expect(areas[0]).toBeLessThan(17)
  })
  it('closes a shape that touches the border', () => {
    expect(loops(contourPath(square(8, (x) => x < 3), 1))).toHaveLength(1)
  })
  it('keeps two separate areas apart, diagonal contact included', () => {
    expect(loops(contourPath(square(8, (x, y) => (x < 3 && y < 3) || (x > 5 && y > 5)), 1))).toHaveLength(2)
    expect(contourPath(square(6, (x, y) => (x === 2 && y === 2) || (x === 3 && y === 3)), 1)).toMatch(/Z$/)
  })
})

describe('colour scale', () => {
  it('puts the threshold in the middle and clamps', () => {
    expect(relativeHeat(5, 5)).toBeCloseTo(0.5)
    expect(relativeHeat(0, 5)).toBe(0)
    expect(relativeHeat(50, 5)).toBe(1)
  })
  it('gets steadily lighter', () => {
    const light = Array.from({ length: 40 }, (_, i) => {
      const [r, g, b] = inferno(i / 39)
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    })
    light.slice(1).forEach((value, i) => expect(value).toBeGreaterThan(light[i]!))
  })
  it('always leaves an outline when a map peaks under the threshold', () => {
    expect(outlineLevel(Float32Array.of(1, 4), 5)).toBeCloseTo(3.4)
    expect(outlineLevel(Float32Array.of(1, 9), 5)).toBe(5)
  })
})
