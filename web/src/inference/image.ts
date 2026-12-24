import { resizeToRgb } from './resize'
import { type ImageSource, InspectorError } from './types'

export const INPUT_SIZE = 224

/** iOS refuses larger canvases. Bigger photos are first reduced by the browser. */
const MAX_CANVAS_PIXELS = 16_000_000

async function decode(source: ImageSource): Promise<ImageData> {
  if (source instanceof ImageData) return source
  let bitmap: ImageBitmap
  if (source instanceof ImageBitmap) {
    bitmap = source
  } else {
    try {
      bitmap = await createImageBitmap(source, {
        imageOrientation: 'from-image', // applies the EXIF rotation, like the Python side
        colorSpaceConversion: 'none', // Pillow ignores colour profiles
      })
    } catch (cause) {
      throw new InspectorError('decode', 'This file could not be read as an image.', { cause })
    }
  }
  const shrink = Math.min(1, Math.sqrt(MAX_CANVAS_PIXELS / (bitmap.width * bitmap.height)))
  const width = Math.max(1, Math.floor(bitmap.width * shrink))
  const height = Math.max(1, Math.floor(bitmap.height * shrink))
  const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })
  if (!context) throw new InspectorError('unsupported', 'This browser cannot read image pixels.')
  context.fillStyle = 'white'
  context.fillRect(0, 0, width, height)
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  return context.getImageData(0, 0, width, height)
}

/** The whole photo squashed to 224x224, interleaved RGB. */
export async function preprocess(source: ImageSource): Promise<Uint8Array<ArrayBuffer>> {
  const { data, width, height } = await decode(source)
  return resizeToRgb(data, width, height, INPUT_SIZE, INPUT_SIZE)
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
