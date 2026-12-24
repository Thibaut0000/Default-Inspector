import { useCallback, useEffect, useState } from 'react'
import type { EngineErrorCode, LoadProgress } from '../inference-types'
import { engineErrorCode, loadInspector } from './inspector'

/** Starts the model download when the page opens and reports it. */
export function useModel() {
  const [progress, setProgress] = useState<LoadProgress | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<EngineErrorCode | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let live = true
    loadInspector((p) => live && setProgress(p)).then(
      () => live && setReady(true),
      (reason: unknown) => live && setError(engineErrorCode(reason)),
    )
    return () => {
      live = false
    }
  }, [attempt])
  const retry = useCallback(() => {
    setError(null)
    setProgress(null)
    setAttempt((n) => n + 1)
  }, [])
  return { progress, ready, error, retry }
}
