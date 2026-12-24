export type FileProblem = 'heic' | 'format' | 'damaged'

/** Reads the signature: extensions and MIME types are often wrong. */
export function sniffImage(head: Uint8Array): 'ok' | FileProblem {
  const text = String.fromCharCode(...head.subarray(0, 16))
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'ok'
  if (text.startsWith('\x89PNG\r\n\x1a\n')) return 'ok'
  if (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP') return 'ok'
  if (text.slice(4, 8) === 'ftyp' && /^(hei|hev|mif1|msf1)/.test(text.slice(8, 12))) return 'heic'
  return 'format'
}

export interface PreparedImage {
  /** Upright display copy, 1600 px at most. */
  image: Blob
  thumbnail: Blob
  width: number
  height: number
}

const canvasBlob = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Canvas could not be encoded'))), 'image/jpeg', quality),
  )

function scaled(source: CanvasImageSource, width: number, height: number, longest: number) {
  const ratio = Math.min(1, longest / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * ratio))
  canvas.height = Math.max(1, Math.round(height * ratio))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas unavailable')
  // JPEG has no alpha; the engine also puts transparent images on white.
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas
}

export async function prepareSource(source: CanvasImageSource, width: number, height: number): Promise<PreparedImage> {
  const display = scaled(source, width, height, 1600)
  const [image, thumbnail] = await Promise.all([canvasBlob(display, 0.9), canvasBlob(scaled(source, width, height, 360), 0.82)])
  return { image, thumbnail, width: display.width, height: display.height }
}

/** Checks a file and decodes it once, EXIF orientation applied. */
export async function prepareFile(file: Blob): Promise<PreparedImage | FileProblem> {
  const kind = sniffImage(new Uint8Array(await file.slice(0, 16).arrayBuffer()))
  if (kind !== 'ok') return kind
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    return 'damaged'
  }
  try {
    return await prepareSource(bitmap, bitmap.width, bitmap.height)
  } finally {
    bitmap.close()
  }
}
