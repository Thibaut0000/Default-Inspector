import { useCallback, useMemo } from 'react'
import { useI18n } from '../i18n'
import { contourPath, inferno, paintHeatmap } from '../lib/heatmap'

const SCALE = `linear-gradient(to right, ${Array.from({ length: 17 }, (_, i) => `rgb(${inferno(i / 16).map(Math.round).join(' ')})`).join(', ')})`

export function HeatmapCanvas({ map, threshold, opacity = 1 }: { map: Float32Array; threshold: number; opacity?: number }) {
  const paint = useCallback((canvas: HTMLCanvasElement | null) => {
    if (canvas) paintHeatmap(canvas, map, threshold)
  }, [map, threshold])
  return <canvas ref={paint} aria-hidden="true" className="absolute inset-0 h-full w-full" style={{ opacity }} />
}

/** Takes the 28 x 28 patch distances. Draws nothing for a healthy image: orange means defect. */
export function DefectOutline({ map, threshold }: { map: Float32Array; threshold: number }) {
  const size = Math.round(Math.sqrt(map.length))
  const path = useMemo(() => contourPath(map, threshold), [map, threshold])
  return (
    <svg aria-hidden="true" data-testid="outline" viewBox={`0 0 ${size} ${size}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" fill="none">
      <path d={path} stroke="#101b35" strokeWidth="5" vectorEffect="non-scaling-stroke" />
      <path d={path} stroke="#ff5a00" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export function HeatmapLegend() {
  const { t } = useI18n()
  return (
    <figure aria-label={t.map.legend} className="text-sm text-muted">
      <div className="h-2" style={{ background: SCALE }} />
      <figcaption className="mt-1 grid grid-cols-3">
        <span>{t.map.low}</span>
        <span className="text-center">{t.map.mid}</span>
        <span className="text-right">{t.map.high}</span>
      </figcaption>
    </figure>
  )
}
