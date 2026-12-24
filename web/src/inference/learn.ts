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
// Mean distance between patches at the same place in two photos. In samples of 30 photos per VisA
// category, photos taken in a row are at least 0.61 apart, while simulated tripod series (noise, 2 px
// shifts, 3 % exposure) stay below 0.48. A copy shifted by more than about 6 px can go unnoticed.
const COPY_DISTANCE = 0.55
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

/**
 * Marks the photos that repeat an earlier one, keeping the first of each group. Left in, a copy would
 * score 0 in leave-one-out and drag the threshold down.
 */
export function findCopies(features: readonly Float32Array[]): boolean[] {
  const kept: Float32Array[] = []
  return features.map((feature) => {
    const isCopy = kept.some((other) => meanGap(feature, other) < COPY_DISTANCE)
    if (!isCopy) kept.push(feature)
    return isCopy
  })
}

function meanGap(a: Float32Array, b: Float32Array): number {
  const dim = a.length / PATCHES
  let total = 0
  for (let start = 0; start < a.length; start += dim) {
    let sum = 0
    for (let i = start; i < start + dim; i++) sum += (a[i]! - b[i]!) ** 2
    total += Math.sqrt(sum)
  }
  return total / PATCHES
}

/** `distances` is the mean patch distance of each photo to the others, null for copies. */
export function findWarnings(
  photos: readonly Uint8Array[],
  distances: readonly (number | null)[],
): PhotoWarning[] {
  const qualities = photos.map(photoQuality)
  const usualSharpness = quantile(qualities.map((q) => q.sharpness), 0.5)
  const usualDistance = quantile(distances.filter((d) => d !== null), 0.5)
  const warnings: PhotoWarning[] = []
  qualities.forEach(({ brightness, sharpness }, index) => {
    const distance = distances[index]!
    if (brightness < DARK_BRIGHTNESS) warnings.push({ index, kind: 'dark' })
    // A dark photo has little contrast, so its sharpness says nothing.
    else if (sharpness < Math.max(BLURRY_SHARPNESS, BLURRY_RATIO * usualSharpness)) {
      warnings.push({ index, kind: 'blurry' })
    }
    if (distance === null) warnings.push({ index, kind: 'duplicate' })
    else if (distance > OUTLIER_RATIO * usualDistance) warnings.push({ index, kind: 'outlier' })
  })
  return warnings
}

function toBank(features: readonly Float32Array[], dim: number): SearchBank {
  const values = new Float32Array(features.length * PATCHES * dim)
  features.forEach((feature, i) => values.set(feature, i * feature.length))
  return toSearchBank(values, dim)
}

/**
 * Learns an object from a few defect-free photos.
 *
 * There is no training: the bank is simply every patch of every photo. The threshold comes from
 * leave-one-out, scoring each photo against the bank made of the others. Copies of a photo count for
 * neither. If fewer than two different photos remain, no threshold can be set and it is 0: callers
 * must check the warnings before using the bank.
 */
export async function learn(
  model: Pick<Model, 'extract' | 'search'>,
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
  const dim = features[0]!.length / PATCHES
  const isCopy = findCopies(features)
  const kept = features.filter((_, i) => !isCopy[i])

  const scores: (number | null)[] = []
  const distances: (number | null)[] = []
  for (const [i, feature] of features.entries()) {
    if (isCopy[i]) {
      scores.push(null)
      distances.push(null)
    } else if (kept.length === 1) {
      scores.push(0)
      distances.push(0)
    } else {
      const others = toBank(kept.filter((other) => other !== feature), dim)
      const found = await model.search(feature, others)
      scores.push(Math.max(...found.distances))
      distances.push(found.distances.reduce((a, b) => a + b) / PATCHES)
    }
    step()
  }

  const threshold = quantile(scores.filter((score) => score !== null), THRESHOLD_QUANTILE)
  const bank = toBank(kept, dim)
  return {
    bank: { data: encodeFloat16(bank.values), patches: bank.bias.length, dim, threshold },
    threshold,
    scores,
    warnings: findWarnings(photos, distances),
  }
}
