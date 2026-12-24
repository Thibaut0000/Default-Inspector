import { toHeatmap } from './upsample'
import { preprocess } from './image'
import { learn } from './learn'
import { Model, openBank, type SearchBank } from './model'
import type { Request, Response, Results } from './protocol'
import {
  type ImageSource,
  type Inspection,
  InspectorError,
  type LearnProgress,
  type MemoryBank,
  type Progress,
} from './types'

let model: Model | undefined
let current: { bank: SearchBank; threshold: number } | undefined

function loadedModel(): Model {
  if (!model) throw new InspectorError('runtime', 'The model is not loaded.')
  return model
}

async function inspect(image: ImageSource, bank?: MemoryBank): Promise<Inspection> {
  if (bank) current = { bank: openBank(bank), threshold: bank.threshold }
  if (!current) throw new InspectorError('runtime', 'No memory bank was given.')
  const { engine } = loadedModel()
  const start = performance.now()
  const rgb = await preprocess(image)
  const preprocessed = performance.now()
  const patches = await loadedModel().extract(rgb)
  const extracted = performance.now()
  const { distances, indices } = await loadedModel().search(patches, current.bank)
  const searched = performance.now()
  const heatmap = toHeatmap(distances)
  const score = Math.max(...distances)
  return {
    score,
    threshold: current.threshold,
    defective: score > current.threshold,
    patchMap: distances,
    heatmap,
    nearest: indices,
    engine,
    timings: {
      preprocess: preprocessed - start,
      extract: extracted - preprocessed,
      search: searched - extracted,
      total: performance.now() - start,
    },
  }
}

async function handle(
  request: Request,
  onProgress: (progress: Progress | LearnProgress) => void,
): Promise<Results[keyof Results]> {
  switch (request.type) {
    case 'load':
      model ??= await Model.load(onProgress, request.engine)
      return model.engine
    case 'inspect':
      return inspect(request.image, request.bank)
    case 'learn': {
      const photos: Uint8Array[] = []
      for (const image of request.images) photos.push(await preprocess(image))
      return learn(loadedModel(), photos, onProgress)
    }
  }
}

const reply = (response: Response) => self.postMessage(response)

// One request at a time: a session cannot run twice at once, and `current` must match its photo.
let queue = Promise.resolve()

self.addEventListener('message', ({ data }: MessageEvent<{ id: number; request: Request }>) => {
  const { id, request } = data
  queue = queue.then(async () => {
    try {
      const result = await handle(request, (progress) => reply({ id, type: 'progress', progress }))
      reply({ id, type: 'result', result })
    } catch (error) {
      const code = error instanceof InspectorError ? error.code : 'runtime'
      const message = error instanceof Error ? error.message : String(error)
      reply({ id, type: 'error', code, message })
    }
  })
})
