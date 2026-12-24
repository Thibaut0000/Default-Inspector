import { useState, type ReactNode } from 'react'
import { SITE_NAME } from '../config'
import { useI18n } from '../i18n'
import { download } from '../lib/csv'
import type { Inspection } from '../lib/db'
import { annotatedPng } from '../lib/exportPng'
import { HeatmapLegend } from './Heatmap'
import { ThresholdGauge, VerdictTitle } from './Verdict'

export interface MapSettings {
  opacity: number
  outline: boolean
}

interface Props {
  item: Inspection
  settings: MapSettings
  onSettings: (settings: MapSettings) => void
  onThreshold: (threshold: number) => void
  children?: ReactNode
}

export function ResultPanel({ item, settings, onSettings, onThreshold, children }: Props) {
  const { t, number, percent } = useI18n()
  const [failed, setFailed] = useState(false)
  const save = async () => {
    try {
      setFailed(false)
      const blob = await annotatedPng(item, { ...settings, t, number, siteName: SITE_NAME })
      download(blob, `${item.fileName.replace(/\.[^.]*$/, '') || 'inspection'}-${SITE_NAME.toLowerCase()}.png`)
    } catch {
      setFailed(true)
    }
  }
  return (
    <div className="space-y-6">
      <div aria-live="polite">
        <VerdictTitle score={item.score} threshold={item.threshold} />
        <p className="mt-2 text-muted [overflow-wrap:anywhere]">{item.objectName}, {item.fileName}</p>
      </div>
      <ThresholdGauge score={item.score} threshold={item.threshold} defaultThreshold={item.defaultThreshold} onChange={onThreshold} />
      <div className="space-y-3 border-t border-line pt-5">
        <label className="block">
          <span className="flex justify-between"><span>{t.map.opacity}</span><span className="num text-muted">{percent(settings.opacity)}</span></span>
          <input type="range" min={0} max={1} step={0.05} value={settings.opacity} onChange={(e) => onSettings({ ...settings, opacity: e.target.valueAsNumber })} />
        </label>
        <HeatmapLegend />
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" className="size-5 accent-ink" checked={settings.outline} onChange={(e) => onSettings({ ...settings, outline: e.target.checked })} />
          {t.map.outline}
        </label>
      </div>
      <dl className="num grid grid-cols-2 gap-4 border-t border-line pt-5">
        <div><dt className="text-sm text-muted">{t.inspect.time}</dt><dd>{number(item.elapsedMs, 0)} ms</dd></div>
        <div><dt className="text-sm text-muted">{t.inspect.engine}</dt><dd>{item.engine === 'webgpu' ? 'WebGPU' : 'WASM'}</dd></div>
      </dl>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn btn-main" onClick={() => void save()}>{t.inspect.export}</button>
        {children}
      </div>
      {failed && <p role="alert">{t.errors.runtime}</p>}
    </div>
  )
}
