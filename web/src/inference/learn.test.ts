import { describe, expect, it } from 'vitest'
import { INPUT_SIZE } from './image'
import { findWarnings, learn, quantile } from './learn'
import { PATCHES } from './model'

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

it('accepts a consistent series', () => {
  const photos = Array.from({ length: 5 }, () => photo(120, 40))
  expect(findWarnings(photos, [1, 1.1, 0.9, 1, 1.05])).toEqual([])
})

it('reports dark, blurry, copied and odd photos', () => {
  const photos = [photo(120, 40), photo(120, 40), photo(15, 14), photo(120, 5), photo(120, 40)]
  expect(findWarnings(photos, [1, null, 1, 1, 2])).toEqual([
    { index: 1, kind: 'duplicate' },
    { index: 2, kind: 'dark' },
    { index: 3, kind: 'blurry' },
    { index: 4, kind: 'outlier' },
  ])
})

it('reports every photo of a series that is entirely blurry', () => {
  const photos = Array.from({ length: 5 }, () => photo(120, 1))
  const kinds = findWarnings(photos, [1, 1, 1, 1, 1]).map(({ kind }) => kind)
  expect(kinds).toEqual(Array.from({ length: 5 }, () => 'blurry'))
})

/** Stands in for the network: every patch of a photo is one 4-value vector plus a little noise. */
const fakeModel: Parameters<typeof learn>[0] = {
  extract: (rgb) =>
    Promise.resolve(
      Float32Array.from({ length: PATCHES * 4 }, (_, i) =>
        i % 4 === 0 ? rgb[0]! / 10 : (rgb[1]! / 1000) * Math.sin(i),
      ),
    ),
  search(patches, bank) {
    const distances = new Float32Array(PATCHES).fill(Infinity)
    const indices = new Uint32Array(PATCHES)
    for (let patch = 0; patch < PATCHES; patch++) {
      for (let row = 0; row < bank.bias.length; row++) {
        let sum = 0
        for (let i = 0; i < 4; i++) sum += (patches[patch * 4 + i]! - bank.values[row * 4 + i]!) ** 2
        if (Math.sqrt(sum) < distances[patch]!) {
          distances[patch] = Math.sqrt(sum)
          indices[patch] = row
        }
      }
    }
    return Promise.resolve({ distances, indices })
  },
}

/** A photo of object number `object`, `take` changing it slightly. */
function shot(object: number, take = 0): Uint8Array {
  const rgb = photo(120, 40)
  rgb.set([object * 10, take])
  return rgb
}

describe('learn', () => {
  it('gives the same bank and threshold with or without copies', async () => {
    const five = [0, 1, 2, 3, 4].map((object) => shot(object))
    const once = await learn(fakeModel, five, () => undefined)
    const twice = await learn(fakeModel, [...five, ...five], () => undefined)
    expect(once.threshold).toBeCloseTo(1)
    expect(twice.threshold).toBe(once.threshold)
    expect(new Uint8Array(twice.bank.data)).toEqual(new Uint8Array(once.bank.data))
    expect(twice.bank.patches).toBe(5 * PATCHES)
    expect(twice.warnings).toEqual([5, 6, 7, 8, 9].map((index) => ({ index, kind: 'duplicate' })))
    expect(twice.scores.slice(5)).toEqual([null, null, null, null, null])
  })

  it('counts a tripod series as one photo', async () => {
    const takes = Array.from({ length: 8 }, (_, take) => shot(3, take * 10))
    const { bank, warnings } = await learn(fakeModel, takes, () => undefined)
    expect(bank.patches).toBe(PATCHES)
    expect(warnings.filter(({ kind }) => kind === 'duplicate')).toHaveLength(7)
  })

  it('reports its progress to the end', async () => {
    const steps: number[] = []
    const photos = [0, 1, 2, 2, 3].map((object) => shot(object))
    await learn(fakeModel, photos, ({ done, total }) => steps.push(done / total))
    expect(steps).toHaveLength(10)
    expect(steps.at(-1)).toBe(1)
  })
})
