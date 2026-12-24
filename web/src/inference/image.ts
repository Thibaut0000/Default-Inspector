import { resize, type Rgb } from './resize'
import { type ImageSource, InspectorError } from './types'

export const INPUT_SIZE = 224

/** iOS refuses canvases above 16 megapixels, so big photos are read in horizontal strips. */
const STRIP_PIXELS = 8_000_000

/** Drops alpha from `rgba`, writing RGB into `target` from pixel `offset`. */
function copyRgb(rgba: Uint8ClampedArray, target: Uint8Array, offset: number): void {
  for (let from = 0, to = offset * 3; from < rgba.length; from += 4, to += 3) {
    target[to] = rgba[from]!
    target[to + 1] = rgba[from + 1]!
    target[to + 2] = rgba[from + 2]!
  }
}

async function openBitmap(source: Blob | ImageBitmap): Promise<ImageBitmap> {
  if (source instanceof ImageBitmap) return source
  try {
    return await createImageBitmap(source, {
      imageOrientation: 'from-image', // applies the EXIF rotation, like the Python side
      colorSpaceConversion: 'none', // Pillow ignores colour profiles
    })
  } catch (cause) {
    throw new InspectorError('decode', 'This file could not be read as an image.', { cause })
  }
}

/** Full-size pixels, transparent areas laid on white. */
async function decode(source: ImageSource): Promise<Rgb> {
  if (source instanceof ImageData) {
    const data = new Uint8Array(source.width * source.height * 3)
    copyRgb(source.data, data, 0)
    return { data, width: source.width, height: source.height }
  }
  const bitmap = await openBitmap(source)
  const { width, height } = bitmap
  const stripHeight = Math.min(height, Math.max(1, Math.floor(STRIP_PIXELS / width)))
  const context = new OffscreenCanvas(width, stripHeight).getContext('2d', {
    willReadFrequently: true,
  })
  if (!context) throw new InspectorError('unsupported', 'This browser cannot read image pixels.')
  context.fillStyle = 'white'
  const data = new Uint8Array(width * height * 3)
  for (let top = 0; top < height; top += stripHeight) {
    const rows = Math.min(stripHeight, height - top)
    context.fillRect(0, 0, width, stripHeight)
    context.drawImage(bitmap, 0, -top)
    copyRgb(context.getImageData(0, 0, width, rows).data, data, top * width)
  }
  bitmap.close()
  return { data, width, height }
}

/** The whole photo squashed to 224x224, interleaved RGB. */
export async function preprocess(source: ImageSource): Promise<Uint8Array> {
  return resize(await decode(source), INPUT_SIZE, INPUT_SIZE).data
}

/** Interleaved bytes to the planar 0..255 floats the model expects. It normalises them itself. */
export function toPlanes(rgb: Uint8Array): Float32Array<ArrayBuffer> {
  const pixels = rgb.length / 3
  const planes = new Float32Array(rgb.length)
  for (let i = 0; i < pixels; i++) {
    planes[i] = rgb[i * 3]!
    planes[pixels + i] = rgb[i * 3 + 1]!
    planes[2 * pixels + i] = rgb[i * 3 + 2]!
  }
  return planes
}
