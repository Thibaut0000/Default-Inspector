import { expect, it } from 'vitest'
import { INPUT_SIZE } from './image'
import { findWarnings, type PhotoMatch, quantile } from './learn'

/** A checkerboard of the given contrast around a mean brightness. */
function photo(mean: number, contrast: number): Uint8Array {
  const rgb = new Uint8Array(INPUT_SIZE * INPUT_SIZE * 3)
  for (let i = 0; i < INPUT_SIZE * INPUT_SIZE; i++) {
    const cell = ((i % INPUT_SIZE) >> 2) + (Math.floor(i / INPUT_SIZE) >> 2)
    rgb.fill(mean + (cell % 2 ? contrast : -contrast), i * 3, i * 3 + 3)
  }
  return rgb
}

it('interpolates quantiles like numpy', () => {
  expect(quantile([4, 1, 3, 2], 0.5)).toBe(2.5)
  expect(quantile([1, 2, 3, 4, 5], 0.95)).toBeCloseTo(4.8)
  expect(quantile([7], 0.95)).toBe(7)
})

const series = (changes: Record<number, Partial<PhotoMatch>> = {}): PhotoMatch[] =>
  Array.from({ length: 5 }, (_, i) => ({
    score: 1.5,
    meanDistance: 1,
    twin: (i + 1) % 5,
    ...changes[i],
  }))

it('accepts a consistent series', () => {
  const photos = Array.from({ length: 5 }, () => photo(120, 40))
  expect(findWarnings(photos, series({ 1: { meanDistance: 1.1 } }))).toEqual([])
})

it('reports dark, blurry and odd photos', () => {
  const photos = [photo(120, 40), photo(120, 40), photo(15, 14), photo(120, 5), photo(120, 40)]
  expect(findWarnings(photos, series({ 4: { meanDistance: 2 } }))).toEqual([
    { index: 2, kind: 'dark' },
    { index: 3, kind: 'blurry' },
    { index: 4, kind: 'outlier' },
  ])
})

it('reports every photo of a series that is entirely blurry', () => {
  const photos = Array.from({ length: 5 }, () => photo(120, 1))
  const kinds = findWarnings(photos, series()).map(({ kind }) => kind)
  expect(kinds).toEqual(Array.from({ length: 5 }, () => 'blurry'))
})

it('reports copies but keeps the first of each group', () => {
  const photos = Array.from({ length: 5 }, () => photo(120, 40))
  const copies = series({
    0: { score: 0.1, twin: 2 },
    2: { score: 0.1, twin: 4 },
    4: { score: 0.1, twin: 2 },
  })
  expect(findWarnings(photos, copies)).toEqual([
    { index: 2, kind: 'duplicate' },
    { index: 4, kind: 'duplicate' },
  ])
})
