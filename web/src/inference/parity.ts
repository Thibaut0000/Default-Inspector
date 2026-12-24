/**
 * Bare page behind /parity.html: runs every sample of the manifest and compares it with the scores
 * computed by Python. `?engine=wasm` or `?engine=webgpu` forces an engine.
 */
import { createInspector, type Engine, type MemoryBank } from './index'

interface Manifest {
  objects: {
    id: string
    bank: string
    patches: number
    dim: number
    threshold: number
    samples: { file: string; score: number; map: string }[]
  }[]
}

export interface ParityReport {
  engine: Engine
  loadMs: number
  photos: {
    file: string
    python: number
    browser: number
    /** Largest gap over the 784 patches. */
    patchGap: number
    sameVerdict: boolean
    preprocess: number
    extract: number
    search: number
  }[]
}

declare global {
  interface Window {
    parity: Promise<ParityReport>
  }
}

const element = (id: string) => document.getElementById(id) as HTMLElement
const base = import.meta.env.BASE_URL
const get = async (path: string) => {
  const response = await fetch(base + path)
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`)
  return response
}

function drawMap(heatmap: Float32Array, threshold: number, caption: string) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 224
  const context = canvas.getContext('2d') as CanvasRenderingContext2D
  const pixels = context.createImageData(224, 224)
  heatmap.forEach((distance, i) => {
    pixels.data.fill((distance / (threshold * 1.5)) * 255, i * 4, i * 4 + 3)
    pixels.data[i * 4 + 3] = 255
  })
  context.putImageData(pixels, 0, 0)
  const figure = document.createElement('figure')
  const text = document.createElement('figcaption')
  text.textContent = caption
  figure.append(canvas, text)
  element('maps').append(figure)
}

async function run(): Promise<ParityReport> {
  const forced = new URLSearchParams(location.search).get('engine')
  const inspector = createInspector({ engine: (forced as Engine | null) ?? undefined })
  const start = performance.now()
  const engine = await inspector.load(({ loadedBytes, totalBytes }) => {
    element('status').textContent =
      `${(loadedBytes / 1e6).toFixed(1)} / ${(totalBytes / 1e6).toFixed(1)} MB`
  })
  const report: ParityReport = { engine, loadMs: performance.now() - start, photos: [] }

  const manifest = (await (await get('models/manifest.json')).json()) as Manifest
  for (const object of manifest.objects) {
    const { patches, dim, threshold } = object
    const data = await (await get(object.bank)).arrayBuffer()
    const bank: MemoryBank = { data, patches, dim, threshold }
    for (const sample of object.samples) {
      const photo = await (await get(sample.file)).blob()
      const expected = new Float32Array(await (await get(sample.map)).arrayBuffer())
      const found = await inspector.inspect(photo, bank)
      const { preprocess, extract, search } = found.timings
      const result = {
        file: sample.file,
        python: sample.score,
        browser: found.score,
        patchGap: Math.max(...found.patchMap.map((value, i) => Math.abs(value - expected[i]!))),
        sameVerdict: found.defective === sample.score > threshold,
        preprocess,
        extract,
        search,
      }
      report.photos.push(result)
      const row = document.createElement('tr')
      for (const text of [
        sample.file.replace('samples/', ''),
        result.python.toFixed(5),
        result.browser.toFixed(5),
        Math.abs(result.browser - result.python).toExponential(1),
        result.patchGap.toExponential(1),
        result.sameVerdict ? 'yes' : 'NO',
        preprocess.toFixed(0),
        extract.toFixed(0),
        search.toFixed(0),
      ]) {
        row.insertCell().textContent = text
      }
      element('rows').append(row)
      drawMap(found.heatmap, threshold, sample.file.replace('samples/', ''))
    }
  }
  inspector.dispose()
  element('status').textContent =
    `Done. Engine: ${engine}, loaded in ${(report.loadMs / 1000).toFixed(1)} s.`
  return report
}

window.parity = run()
window.parity.catch((error: unknown) => {
  element('status').textContent = `Failed: ${String(error)}`
})
