import type { LoadProgress } from '../inference-types'
import { useI18n } from '../i18n'

export function ModelProgress({ progress }: { progress: LoadProgress | null }) {
  const { t, number } = useI18n()
  const share = progress?.totalBytes ? Math.min(1, progress.loadedBytes / progress.totalBytes) : 0
  const mb = (bytes: number) => number(bytes / 1e6, 1)
  return (
    <div>
      <p className="num flex justify-between gap-4">
        <span>{t.inspect.loadingModel}</span>
        {progress && <span>{t.inspect.megabytes(mb(progress.loadedBytes), mb(progress.totalBytes))}</span>}
      </p>
      <div role="progressbar" aria-label={t.inspect.loadingModel} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} className="mt-2 h-1 overflow-hidden bg-line">
        <div className="h-full origin-left bg-ink transition-transform duration-200" style={{ transform: `scaleX(${share})` }} />
      </div>
      <p className="mt-2 text-sm text-muted">{t.inspect.once}</p>
    </div>
  )
}
