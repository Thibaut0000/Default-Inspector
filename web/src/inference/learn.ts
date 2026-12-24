import { encodeFloat16 } from './float16'
import { INPUT_SIZE } from './image'
import { type Model, PATCHES, type SearchBank, toSearchBank } from './model'
import { InspectorError, type LearnedObject, type LearnProgress, type PhotoWarning } from './types'

export const MIN_PHOTOS = 5
export const MAX_PHOTOS = 30

/** Same quantile as THRESHOLD_QUANTILE in ml/inspector/evaluate.py. */
const THRESHOLD_QUANTILE = 0.95

// Calibrated on VisA. Its darkest valid photos average 27 of 255.
const DARK_BRIGHTNESS = 20
// A valid photo is at least 0.83 times as sharp as its series, against 0.20 to 0.41 after a 1 px blur
// at model size. When the whole series is blurry, only the absolute limit can tell: valid photos
// start at 8.3, and a 2 px blur brings them all below 3.5.
const BLURRY_RATIO = 0.5
const BLURRY_SHARPNESS = 4
// Consecutive photos of different objects score at least 0.86 against each other. The same picture
// taken again scores close to 0, which would drag the threshold down.
const DUPLICATE_SCORE = 0.7
// In random series of 10, the mean patch distance of a photo stays below 1.23 times the median, and
// a photo of another object starts at 1.38.
const OUTLIER_RATIO = 1.3

/** Linear interpolation between ranks, like `numpy.quantile`. */
export function quantile(values: readonly number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b)
  const position = (sorted.length - 1) * q
  const below = Math.floor(position)
  const above = Math.min(sorted.length - 1, below + 1)
  return sorted[below]! + (sorted[above]! - sorted[below]!) * (position - below)
}

/** Mean brightness (0..255) and sharpness (standard deviation of the Laplacian) of a photo. */
export function photoQuality(rgb: Uint8Array): { brightness: number; sharpness: number } {
  const size = INPUT_SIZE
  const gray = new Float32Array(size * size)
  let total = 0
  for (let i = 0; i < gray.length; i++) {
    gray[i] = 0.299 * rgb[i * 3]! + 0.587 * rgb[i * 3 + 1]! + 0.114 * rgb[i * 3 + 2]!
    total += gray[i]!
  }
  let sum = 0
  let squares = 0
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const i = y * size + x
      const edge = gray[i - 1]! + gray[i + 1]! + gray[i - size]! + gray[i + size]! - 4 * gray[i]!
      sum += edge
      squares += edge * edge
    }
  }
  const count = (size - 2) ** 2
  return {
    brightness: total / gray.length,
    sharpness: Math.sqrt(Math.max(0, squares / count - (sum / count) ** 2)),
  }
}

export interface PhotoMatch {
  /** Leave-one-out score. */
  score: number
  /** Mean patch distance to the other photos. */
  meanDistance: number
  /** The other photo that most patches were matched to. */
  twin: number
}

/** Photos that repeat an earlier one. The first of each group of copies is kept. */
function findDuplicates(matches: readonly PhotoMatch[]): Set<number> {
  const group = matches.map((_, index) => index)
  matches.forEach(({ score, twin }, index) => {
    if (score >= DUPLICATE_SCORE) return
    const merged = Math.min(group[index]!, group[twin]!)
    const absorbed = [group[index]!, group[twin]!]
    group.forEach((g, i) => {
      if (absorbed.includes(g)) group[i] = merged
    })
  })
  return new Set(group.flatMap((first, index) => (first === index ? [] : [index])))
}

export function findWarnings(
  photos: readonly Uint8Array[],
  matches: readonly PhotoMatch[],
): PhotoWarning[] {
  const qualities = photos.map(photoQuality)
  const usualSharpness = quantile(qualities.map((q) => q.sharpness), 0.5)
  const usualDistance = quantile(matches.map((m) => m.meanDistance), 0.5)
  const duplicates = findDuplicates(matches)
  const warnings: PhotoWarning[] = []
  qualities.forEach(({ brightness, sharpness }, index) => {
    if (brightness < DARK_BRIGHTNESS) warnings.push({ index, kind: 'dark' })
    // A dark photo has little contrast, so its sharpness says nothing.
    else if (sharpness < Math.max(BLURRY_SHARPNESS, BLURRY_RATIO * usualSharpness)) {
      warnings.push({ index, kind: 'blurry' })
    }
    if (duplicates.has(index)) warnings.push({ index, kind: 'duplicate' })
    if (matches[index]!.meanDistance > OUTLIER_RATIO * usualDistance) {
      warnings.push({ index, kind: 'outlier' })
    }
  })
  return warnings
}

/** The patches of every photo but one. */
function withoutPhoto(all: SearchBank, photo: number): SearchBank {
  const values = new Float32Array(all.values.length - PATCHES * all.dim)
  const bias = new Float32Array(all.bias.length - PATCHES)
  const start = photo * PATCHES
  const end = start + PATCHES
  values.set(all.values.subarray(0, start * all.dim))
  values.set(all.values.subarray(end * all.dim), start * all.dim)
  bias.set(all.bias.subarray(0, start))
  bias.set(all.bias.subarray(end), start)
  return { values, bias, dim: all.dim }
}

/** `indices` are rows of the bank made without `photo`. */
function mostMatchedPhoto(indices: Uint32Array, photo: number, photoCount: number): number {
  const votes = new Array<number>(photoCount).fill(0)
  for (const index of indices) {
    const other = Math.floor(index / PATCHES)
    votes[other < photo ? other : other + 1]!++
  }
  return votes.indexOf(Math.max(...votes))
}

/**
 * Learns an object from a few defect-free photos.
 *
 * There is no training: the bank is simply every patch of every photo. The threshold comes from
 * leave-one-out, scoring each photo against the bank made of the others.
 */
export async function learn(
  model: Model,
  photos: readonly Uint8Array[],
  onProgress: (progress: LearnProgress) => void,
): Promise<LearnedObject> {
  if (photos.length < MIN_PHOTOS || photos.length > MAX_PHOTOS) {
    throw new InspectorError('runtime', `Expected ${MIN_PHOTOS} to ${MAX_PHOTOS} photos.`)
  }
  const total = photos.length * 2
  let done = 0
  const step = () => onProgress({ done: ++done, total })

  const features: Float32Array<ArrayBuffer>[] = []
  for (const photo of photos) {
    features.push(await model.extract(photo))
    step()
  }
  const length = features[0]!.length
  const dim = length / PATCHES
  const values = new Float32Array(length * photos.length)
  features.forEach((feature, i) => values.set(feature, i * length))
  const all = toSearchBank(values, dim)

  const matches: PhotoMatch[] = []
  for (let photo = 0; photo < photos.length; photo++) {
    const { distances, indices } = await model.search(features[photo]!, withoutPhoto(all, photo))
    matches.push({
      score: Math.max(...distances),
      meanDistance: distances.reduce((a, b) => a + b) / PATCHES,
      twin: mostMatchedPhoto(indices, photo, photos.length),
    })
    step()
  }

  const scores = matches.map((match) => match.score)
  const threshold = quantile(scores, THRESHOLD_QUANTILE)
  return {
    bank: { data: encodeFloat16(values), patches: all.bias.length, dim, threshold },
    threshold,
    scores,
    warnings: findWarnings(photos, matches),
  }
}
