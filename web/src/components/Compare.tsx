import { useMemo, useState } from 'react'
import { useI18n } from '../i18n'
import { HERO_SIZES } from '../lib/hero'
import { toHeatmap } from '../inference/upsample'
import { SampleImage } from './SampleImage'
import { DefectOutline, HeatmapCanvas } from './Heatmap'

interface Props {
  photo: string
  alt: string
  /** 28 x 28 distances computed in advance by the evaluation code. Null while they load. */
  patchMap: Float32Array | null
  score: number
  threshold: number
}

/** Photo on one side of the handle, real heatmap on the other. */
export function Compare({ photo, alt, patchMap, score, threshold }: Props) {
  const { t, percent } = useI18n()
  const [split, setSplit] = useState(62)
  const [ratio, setRatio] = useState(1404 / 1070)
  const heatmap = useMemo(() => patchMap && toHeatmap(patchMap), [patchMap])
  return (
    <div className="table-surface p-3 sm:p-5">
      <div className="group relative overflow-hidden" style={{ aspectRatio: ratio }}>
        <SampleImage file={photo} alt={alt} sizes={HERO_SIZES} fetchPriority="high" className="absolute inset-0 h-full w-full" onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} />
        {heatmap && (
          <>
            <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>
              <HeatmapCanvas map={heatmap} threshold={threshold} opacity={0.68} />
              {patchMap && score > threshold && <DefectOutline map={patchMap} threshold={threshold} />}
            </div>
            <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_18px_5px_rgb(214_236_255/0.75)]" style={{ left: `${split}%` }}>
              <span className="absolute left-1/2 top-1/2 grid h-14 w-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-[3px] bg-white group-focus-within:outline-3 group-focus-within:outline-offset-2 group-focus-within:outline-[#101b35]">
                <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="#101b35" strokeWidth="2"><path d="m7 5-5 5 5 5M13 5l5 5-5 5" /></svg>
              </span>
            </div>
            <input type="range" aria-label={t.map.compare} aria-valuetext={percent(split / 100)} min={0} max={100} value={split} onChange={(e) => setSplit(e.target.valueAsNumber)} className="absolute inset-0 !h-full cursor-ew-resize touch-pan-y opacity-0" />
          </>
        )}
      </div>
    </div>
  )
}
