import type { ReactNode } from 'react'
import { BlobImage } from './BlobImage'
import { DefectOutline, HeatmapCanvas } from './Heatmap'

export interface StageView {
  heatmap: Float32Array
  patchMap: Float32Array
  score: number
  threshold: number
}

interface Props {
  image: Blob | string
  alt: string
  width: number
  height: number
  view?: StageView
  opacity?: number
  outline?: boolean
  scanning?: boolean
  /** Sweep the beam once when the heatmap appears. */
  reveal?: boolean
  children?: ReactNode
}

/** The inspected photo on the light table, with its heatmap stretched exactly over it. */
export function Stage({ image, alt, width, height, view, opacity = 0.6, outline = true, scanning, reveal, children }: Props) {
  const ratio = width / height
  return (
    <div className="table-surface flex items-center justify-center p-3 sm:p-6">
      <div className="relative overflow-hidden" style={{ aspectRatio: ratio, width: `min(100%, calc(70vh * ${ratio}))` }}>
        <BlobImage source={image} alt={alt} className="absolute inset-0 h-full w-full" />
        {view && (
          <div className={reveal ? 'reveal' : 'absolute inset-0'}>
            <div className={reveal ? 'reveal-content' : 'absolute inset-0'}>
              <HeatmapCanvas map={view.heatmap} threshold={view.threshold} opacity={opacity} />
              {outline && view.score > view.threshold && <DefectOutline map={view.patchMap} threshold={view.threshold} />}
            </div>
          </div>
        )}
        {scanning && <div className="scan" />}
        {children}
      </div>
    </div>
  )
}
