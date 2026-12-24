import { useI18n } from '../i18n'

/** Shape carries the verdict as well as colour: hatched diamond for a defect, plain circle otherwise. */
export function VerdictMark({ defective, className = 'size-6' }: { defective: boolean; className?: string }) {
  return defective ? (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`${className} shrink-0 text-signal`}>
      <path d="M12 1.5 22.5 12 12 22.5 1.5 12Z" fill="currentColor" />
      <path d="M12 6.5v7M12 16v2.4" stroke="#101b35" strokeWidth="2.6" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`${className} shrink-0`} fill="none" stroke="currentColor" strokeWidth="2.2">
      <circle cx="12" cy="12" r="9.5" />
      <path d="m7.5 12.3 3 3 6-6.6" />
    </svg>
  )
}

export function VerdictTitle({ score, threshold }: { score: number; threshold: number }) {
  const { t } = useI18n()
  const defective = score > threshold
  return (
    <p className="flex items-center gap-3 text-2xl font-semibold leading-tight [font-stretch:112%]" data-testid="verdict" data-defective={defective}>
      <VerdictMark defective={defective} className="size-8" />
      {defective ? t.verdict.defect : t.verdict.ok}
    </p>
  )
}

/** Score and threshold on one axis; the threshold is the handle. */
export function ThresholdGauge({ score, threshold, defaultThreshold, onChange }: { score: number; threshold: number; defaultThreshold: number; onChange: (value: number) => void }) {
  const { t, number } = useI18n()
  const min = Math.min(defaultThreshold * 0.4, score * 0.9)
  const max = Math.max(defaultThreshold * 1.8, score * 1.1)
  const position = (score - min) / (max - min)
  const changed = Math.abs(threshold - defaultThreshold) > 1e-6
  return (
    <div>
      <dl className="num flex justify-between gap-4">
        <div>
          <dt className="text-sm text-muted">{t.verdict.score}</dt>
          <dd className="text-3xl font-semibold [font-stretch:112%]" data-testid="score">{number(score)}</dd>
        </div>
        <div className="text-right">
          <dt className="text-sm text-muted">{t.verdict.threshold}</dt>
          <dd className="text-3xl [font-stretch:112%]" data-testid="threshold">{number(threshold)}</dd>
        </div>
      </dl>
      {/* 11 px is the width of the slider handle, whose centre never reaches the ends of the track. */}
      <div className="relative mt-3 h-3" aria-hidden="true">
        <span className={`absolute top-0 -translate-x-1/2 border-x-[7px] border-t-[10px] border-x-transparent ${score > threshold ? 'border-t-signal' : 'border-t-ink'}`} style={{ left: `calc(5.5px + (100% - 11px) * ${position})` }} />
      </div>
      <input type="range" aria-label={t.verdict.threshold} aria-valuetext={number(threshold)} min={min} max={max} step={(max - min) / 400} value={threshold} onChange={(e) => onChange(e.target.valueAsNumber)} />
      <p className="text-sm text-muted">{t.inspect.thresholdHint}</p>
      {changed && (
        <button type="button" className="link mt-1 min-h-8 text-sm" onClick={() => onChange(defaultThreshold)}>
          {t.inspect.resetThreshold}
        </button>
      )}
    </div>
  )
}
