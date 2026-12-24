import { useEffect, useRef, useState } from 'react'
import type { InspectResult } from '../inference-types'
import { useI18n } from '../i18n'
import { grabFrame, useCamera } from '../lib/camera'
import { engineErrorCode, enqueue, loadInspector } from '../lib/inspector'
import { publicUrl } from '../lib/manifest'
import type { InspectableObject } from '../lib/objects'
import { CameraView } from './CameraView'
import { DefectOutline, HeatmapCanvas } from './Heatmap'
import { Notice } from './Notice'
import { ThresholdGauge, VerdictTitle } from './Verdict'

export interface LiveFrame {
  canvas: HTMLCanvasElement
  result: InspectResult
  elapsedMs: number
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))

/** Give it a `key` per object: it starts afresh when the object changes. */
export function LiveInspector({ object, onKeep, onClose }: { object: InspectableObject; onKeep: (frame: LiveFrame, threshold: number) => void; onClose: () => void }) {
  const { t, number } = useI18n()
  const camera = useCamera()
  const [aspect, setAspect] = useState(object.aspect ?? 4 / 3)
  const [frame, setFrame] = useState<LiveFrame | null>(null)
  const [threshold, setThreshold] = useState<number | null>(null)
  const [error, setError] = useState<ReturnType<typeof engineErrorCode> | null>(null)
  const sample = object.aspect === null ? object.samples[0]?.file : undefined

  // The guide takes the shape of the reference photos, because the model stretches every image to a square.
  useEffect(() => {
    if (!sample) return
    const image = new Image()
    image.onload = () => setAspect(image.naturalWidth / image.naturalHeight)
    image.src = publicUrl(sample)
    return () => {
      image.onload = null
    }
  }, [sample])

  const { video, status } = camera
  const bankOf = useRef(object.bank)
  useEffect(() => {
    if (status !== 'live') return
    let stopped = false
    const run = async () => {
      const [inspector, bank] = await Promise.all([loadInspector(), bankOf.current()])
      while (!stopped) {
        await nextFrame()
        const canvas = video.current && !stopped ? grabFrame(video.current, aspect) : null
        if (!canvas) continue
        const bitmap = await createImageBitmap(canvas)
        const { result, elapsedMs } = await enqueue(async () => {
          const start = performance.now()
          return { result: await inspector.inspect(bitmap, bank), elapsedMs: performance.now() - start }
        })
        if (!stopped) setFrame({ canvas, result, elapsedMs })
      }
    }
    run().catch((reason: unknown) => !stopped && setError(engineErrorCode(reason)))
    return () => {
      stopped = true
    }
  }, [status, video, aspect])

  const limit = threshold ?? frame?.result.threshold ?? 0
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <CameraView camera={camera} aspect={aspect}>
        {frame && (
          <>
            <HeatmapCanvas map={frame.result.heatmap} threshold={limit} opacity={0.5} />
            {frame.result.score > limit && <DefectOutline map={frame.result.heatmap} threshold={limit} />}
          </>
        )}
      </CameraView>
      <div className="space-y-6">
        {error && <Notice>{t.errors[error]}</Notice>}
        {frame ? (
          <>
            <VerdictTitle score={frame.result.score} threshold={limit} />
            <ThresholdGauge score={frame.result.score} threshold={limit} defaultThreshold={frame.result.threshold} onChange={setThreshold} />
            <p className="num text-muted">{t.camera.rate(number(1000 / frame.elapsedMs, 1))}, {frame.result.engine === 'webgpu' ? 'WebGPU' : 'WASM'}</p>
          </>
        ) : (
          !error && status === 'live' && <p role="status">{t.inspect.loadingModel}</p>
        )}
        <div className="flex flex-wrap gap-3">
          <button type="button" className="btn btn-main" disabled={!frame} onClick={() => frame && onKeep(frame, limit)}>{t.camera.keep}</button>
          <button type="button" className="btn" onClick={onClose}>{t.camera.stop}</button>
        </div>
      </div>
    </div>
  )
}
