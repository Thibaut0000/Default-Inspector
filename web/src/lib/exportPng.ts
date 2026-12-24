import type { Dictionary } from '../i18n/en'
import { isDefective, type Inspection } from './db'
import { contourPath, outlineLevel, paintHeatmap } from './heatmap'

/** The photo as shown on the table, with a caption strip underneath. */
export async function annotatedPng(item: Inspection, options: { opacity: number; outline: boolean; t: Dictionary; number: (v: number) => string; siteName: string }): Promise<Blob> {
  const { opacity, outline, t, number, siteName } = options
  const bitmap = await createImageBitmap(item.image)
  // Small photos are enlarged so that the caption stays readable.
  const scale = Math.max(1, 900 / bitmap.width)
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)
  const unit = width / 100
  const strip = Math.round(unit * 9)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height + strip
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas unavailable')
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  const heat = document.createElement('canvas')
  paintHeatmap(heat, item.heatmap, item.threshold)
  context.globalAlpha = opacity
  context.drawImage(heat, 0, 0, width, height)
  context.globalAlpha = 1

  const defective = isDefective(item)
  if (outline && defective) {
    const outlinePath = new Path2D()
    outlinePath.addPath(new Path2D(contourPath(item.heatmap, outlineLevel(item.heatmap, item.threshold))), new DOMMatrix().scale(width / heat.width, height / heat.height))
    for (const [color, size] of [['#101b35', 0.6], ['#ff5a00', 0.3]] as const) {
      context.strokeStyle = color
      context.lineWidth = unit * size
      context.stroke(outlinePath)
    }
  }

  context.fillStyle = '#101b35'
  context.fillRect(0, height, width, strip)
  await document.fonts.ready
  const family = '"Archivo Variable", sans-serif'
  const y = height + strip / 2
  context.textBaseline = 'middle'
  if (defective) {
    context.fillStyle = '#ff5a00'
    context.fillRect(0, height, unit, strip)
  }
  context.fillStyle = '#ffffff'
  context.font = `600 ${unit * 2.8}px ${family}`
  context.fillText(defective ? t.verdict.defect : t.verdict.ok, unit * 3, y)
  context.font = `400 ${unit * 1.9}px ${family}`
  context.textAlign = 'right'
  const facts = [item.objectName, `${t.verdict.score} ${number(item.score)}`, `${t.verdict.threshold} ${number(item.threshold)}`, siteName]
  context.fillText(facts.join('   '), width - unit * 3, y, unit * 58)
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Export failed'))), 'image/png'))
}
