import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ResultPanel, type MapSettings } from '../components/ResultPanel'
import { Stage } from '../components/Stage'
import { useI18n } from '../i18n'
import { deleteInspection, getInspection, updateThreshold, type Inspection } from '../lib/db'
import { useTitle } from '../lib/useTitle'

export function HistoryDetail() {
  const { t, date } = useI18n()
  useTitle(t.titles.history)
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [item, setItem] = useState<Inspection | null | undefined>()
  const [settings, setSettings] = useState<MapSettings>({ opacity: 0.6, outline: true })
  useEffect(() => {
    let live = true
    getInspection(id).then((found) => live && setItem(found ?? null), () => live && setItem(null))
    return () => {
      live = false
    }
  }, [id])

  const back = <Link to="/history" className="link inline-flex min-h-11 items-center">{t.history.back}</Link>
  if (item === undefined) return <p role="status">{t.history.loading}</p>
  if (item === null) return <div className="space-y-4"><p className="text-xl">{t.history.gone}</p>{back}</div>

  const setThreshold = (threshold: number) => {
    setItem({ ...item, threshold })
    void updateThreshold(item.id, threshold).catch(() => undefined)
  }
  const remove = async () => {
    await deleteInspection(item.id).catch(() => undefined)
    void navigate('/history')
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        {back}
        <h1 className="num text-base font-normal text-muted [font-stretch:100%]">{date(item.createdAt)}</h1>
      </div>
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <Stage image={item.image} alt={`${t.map.alt}: ${item.fileName}`} width={item.width} height={item.height} view={item} opacity={settings.opacity} outline={settings.outline} />
        <ResultPanel item={item} settings={settings} onSettings={setSettings} onThreshold={setThreshold}>
          <button type="button" className="btn" onClick={() => void remove()}>{t.history.delete}</button>
        </ResultPanel>
      </div>
    </div>
  )
}
