/**
 * Port of Pillow's `Image.resize(size, Image.BILINEAR)`, down to its fixed-point rounding.
 *
 * Canvas scaling is not specified and differs between browsers and from Pillow. The memory banks are
 * built in Python, so the same photo has to give the same 224x224 pixels here, or every distance
 * shifts. When shrinking, the triangle filter widens with the scale: it averages all source pixels.
 */

const PRECISION_BITS = 32 - 8 - 2

interface Kernel {
  /** First source pixel used by each output pixel. */
  starts: Int32Array
  /** Number of source pixels used by each output pixel. */
  counts: Int32Array
  weights: Int32Array
  /** Weights reserved per output pixel. */
  stride: number
}

function triangleKernel(inputSize: number, outputSize: number): Kernel {
  const scale = inputSize / outputSize
  const support = Math.max(scale, 1)
  const stride = Math.ceil(support) * 2 + 1
  const starts = new Int32Array(outputSize)
  const counts = new Int32Array(outputSize)
  const weights = new Int32Array(outputSize * stride)
  const row = new Float64Array(stride)
  for (let out = 0; out < outputSize; out++) {
    const center = (out + 0.5) * scale
    const start = Math.max(0, Math.trunc(center - support + 0.5))
    const count = Math.min(inputSize, Math.trunc(center + support + 0.5)) - start
    let sum = 0
    for (let i = 0; i < count; i++) {
      row[i] = Math.max(0, 1 - Math.abs((i + start - center + 0.5) / support))
      sum += row[i]!
    }
    for (let i = 0; i < count; i++) {
      weights[out * stride + i] = Math.trunc(0.5 + (row[i]! / sum) * (1 << PRECISION_BITS))
    }
    starts[out] = start
    counts[out] = count
  }
  return { starts, counts, weights, stride }
}

/** One interleaved RGB image. */
interface Rgb {
  data: Uint8Array<ArrayBuffer>
  width: number
  height: number
}

const HALF = 1 << (PRECISION_BITS - 1)

function resizeWidth({ data, width, height }: Rgb, outWidth: number): Rgb {
  const { starts, counts, weights, stride } = triangleKernel(width, outWidth)
  const output = new Uint8Array(outWidth * height * 3)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < outWidth; x++) {
      let r = HALF
      let g = HALF
      let b = HALF
      let source = (y * width + starts[x]!) * 3
      const first = x * stride
      const last = first + counts[x]!
      for (let i = first; i < last; i++, source += 3) {
        const weight = weights[i]!
        r += data[source]! * weight
        g += data[source + 1]! * weight
        b += data[source + 2]! * weight
      }
      const target = (y * outWidth + x) * 3
      output[target] = r >> PRECISION_BITS
      output[target + 1] = g >> PRECISION_BITS
      output[target + 2] = b >> PRECISION_BITS
    }
  }
  return { data: output, width: outWidth, height }
}

function resizeHeight({ data, width, height }: Rgb, outHeight: number): Rgb {
  const { starts, counts, weights, stride } = triangleKernel(height, outHeight)
  const rowLength = width * 3
  const output = new Uint8Array(rowLength * outHeight)
  for (let y = 0; y < outHeight; y++) {
    const first = y * stride
    const last = first + counts[y]!
    for (let x = 0; x < rowLength; x++) {
      let sum = HALF
      let source = starts[y]! * rowLength + x
      for (let i = first; i < last; i++, source += rowLength) sum += data[source]! * weights[i]!
      output[y * rowLength + x] = sum >> PRECISION_BITS
    }
  }
  return { data: output, width, height: outHeight }
}

/** Resizes RGBA pixels and drops alpha. Returns interleaved RGB. */
export function resizeToRgb(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  outWidth: number,
  outHeight: number,
): Uint8Array<ArrayBuffer> {
  const data = new Uint8Array(width * height * 3)
  for (let from = 0, to = 0; from < rgba.length; from += 4, to += 3) {
    data[to] = rgba[from]!
    data[to + 1] = rgba[from + 1]!
    data[to + 2] = rgba[from + 2]!
  }
  const image = { data, width, height }
  // Each pass rounds, so their order changes the result. Since version 13, Pillow starts with the
  // height when it shrinks more than twice as much as the width, as with portrait phone photos.
  const shrinkHeight = height - outHeight
  const heightFirst = shrinkHeight > 0 && shrinkHeight > (width - outWidth) * 2
  const resized = heightFirst
    ? resizeWidth(resizeHeight(image, outHeight), outWidth)
    : resizeHeight(resizeWidth(image, outWidth), outHeight)
  return resized.data
}
