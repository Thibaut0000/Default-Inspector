import { describe, expect, it } from 'vitest'
import { contourPath, inferno, relativeHeat } from './heatmap'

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
  it('is visible around a single patch just above the threshold', () => {
    const map = new Float32Array(784).fill(1)
    map[400] = 1.0001
    const areas = loops(contourPath(map, 1))
    expect(areas).toHaveLength(1)
    expect(areas[0]).toBeGreaterThan(0.5)
  })
  it('is empty when nothing reaches the level', () => {
    expect(contourPath(new Float32Array(64), 1)).toBe('')
  })
  it('closes one loop around a block', () => {
    const areas = loops(contourPath(square(10, (x, y) => x >= 3 && x < 7 && y >= 3 && y < 7), 1))
    expect(areas).toHaveLength(1)
    expect(areas[0]).toBeGreaterThan(12)
    expect(areas[0]).toBeLessThan(18)
  })
  it('closes a shape that touches the border', () => {
    expect(loops(contourPath(square(8, (x) => x < 3), 1))).toHaveLength(1)
  })
  it('keeps two separate areas apart, diagonal contact included', () => {
    expect(loops(contourPath(square(8, (x, y) => (x < 3 && y < 3) || (x > 5 && y > 5)), 1))).toHaveLength(2)
    expect(contourPath(square(6, (x, y) => (x === 2 && y === 2) || (x === 3 && y === 3)), 1)).toMatch(/Z$/)
  })
})

describe('outline and verdict agree', () => {
  const parse = (path: string) => path.split('Z').filter(Boolean).map((loop) => loop.slice(1).split('L').map((p) => p.split(' ').map(Number) as [number, number]))
  const inside = (points: [number, number][], x: number, y: number) =>
    points.reduce((hit, [ax, ay], i) => {
      const [bx, by] = points[(i + 1) % points.length]!
      return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !hit : hit
    }, false)

  it('holds every patch above the threshold, and at least one per area, in 200 random maps', () => {
    let seed = 1
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
    for (let run = 0; run < 200; run++) {
      const map = Float32Array.from({ length: 144 }, () => random() ** 3)
      const threshold = 0.3 + 0.6 * random()
      // For each loop, which patch centres it surrounds.
      const members = parse(contourPath(map, threshold)).map((points) => Array.from(map, (_, i) => inside(points, (i % 12) + 0.5, Math.floor(i / 12) + 0.5)))
      expect(members.every((m) => m.some((inArea, i) => inArea && map[i]! > threshold))).toBe(true)
      map.forEach((v, i) => v > threshold && expect(members.some((m) => m[i])).toBe(true))
    }
  })
  it('gives nothing when the score equals the threshold', () => {
    expect(contourPath(Float32Array.of(1, 1, 1, 2), 2)).toBe('')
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
})
