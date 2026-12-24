import { expect, it } from 'vitest'
import fixtures from './fixtures.json'
import { MAP_SIZE, toHeatmap } from './upsample'

it('matches the Python heatmap', () => {
  const patches = Float32Array.from({ length: 784 }, (_, i) => (i * 37) % 101)
  const map = toHeatmap(patches)
  for (const { x, y, value } of fixtures.heatmap) {
    expect(map[y * MAP_SIZE + x]).toBeCloseTo(value, 3)
  }
})

it('keeps a uniform map uniform, borders included', () => {
  const map = toHeatmap(new Float32Array(784).fill(2))
  for (const value of map) expect(value).toBeCloseTo(2, 5)
})
