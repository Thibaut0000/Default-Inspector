import { useEffect, useState } from 'react'
import { publicUrl, type Localized } from './manifest'

export interface CategoryMetrics {
  id: string
  name: Localized
  inDemo: boolean
  nTrain: number | null
  nTestGood: number | null
  nTestDefect: number | null
  imageAuroc: number | null
  pixelAuroc: number | null
  aupro: number | null
  precision: number | null
  recall: number | null
  /** Share of healthy test photos flagged as defective. */
  falseAlarmRate?: number | null
  threshold: number | null
}

export interface FailureCase {
  id: string
  file: string
  label: 'normal' | 'anomaly'
  score: number
  threshold: number
}

export interface Metrics {
  generatedAt: string
  categories: CategoryMetrics[]
  failures?: FailureCase[]
}

/** undefined while loading, null when no evaluation has been published. */
export function useMetrics(): Metrics | null | undefined {
  const [metrics, setMetrics] = useState<Metrics | null>()
  useEffect(() => {
    let live = true
    fetch(publicUrl('metrics.json'))
      .then(async (r) => (r.ok && r.headers.get('content-type')?.includes('json') ? ((await r.json()) as Metrics) : null))
      .catch(() => null)
      .then((value) => live && setMetrics(value?.categories?.length ? value : null))
    return () => {
      live = false
    }
  }, [])
  return metrics
}
