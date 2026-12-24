import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { BlobImage } from '../components/BlobImage'
import { Notice } from '../components/Notice'
import { VerdictMark } from '../components/Verdict'
import { useI18n } from '../i18n'
import { download, inspectionsCsv } from '../lib/csv'
import { clearInspections, deleteInspection, deleteOldest, isDefective, listInspections, storageUse, type Inspection } from '../lib/db'
import { useTitle } from '../lib/useTitle'

const NEARLY_FULL = 0.8
const FREE_COUNT = 20

const sorts: Record<string, (a: Inspection, b: Inspection) => number> = {
  newest: (a, b) => b.createdAt - a.createdAt,
  oldest: (a, b) => a.createdAt - b.createdAt,
  highest: (a, b) => b.score - a.score,
  lowest: (a, b) => a.score - b.score,
}

export function History() {
  const { t, number, percent, date } = useI18n()
  useTitle(t.titles.history)
  const [params, setParams] = useSearchParams()
  const [items, setItems] = useState<Inspection[] | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [use, setUse] = useState<number | null>(null)
  const [confirming, setConfirming] = useState(false)

  const reload = useCallback(async () => {
    try {
      setItems(await listInspections())
    } catch {
      setItems([])
      setUnavailable(true)
    }
    setUse(await storageUse())
  }, [])
  useEffect(() => {
    // Loading from IndexedDB: state changes only once the promise settles.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload()
  }, [reload])

  const object = params.get('object') ?? ''
  const verdict = params.get('verdict') ?? ''
  const sort = params.get('sort') ?? 'newest'
  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  const objects = useMemo(() => [...new Map((items ?? []).map((i) => [i.objectId, i.objectName]))], [items])
  const shown = useMemo(
    () =>
      (items ?? [])
        .filter((i) => (!object || i.objectId === object) && (!verdict || isDefective(i) === (verdict === 'defect')))
        .sort(sorts[sort] ?? sorts.newest),
    [items, object, verdict, sort],
  )

  if (!items) return <p role="status">{t.history.loading}</p>
  // Provided examples say nothing about the visitor's parts.
  const own = items.filter((i) => !i.isExample)
  const after = (action: Promise<unknown>) => void action.then(reload, reload)

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h1 className="text-4xl sm:text-5xl">{t.history.title}</h1>
          {items.length > 0 && <p className="num mt-3 text-xl">{t.history.summary(own.length)}{own.length > 0 && `, ${t.history.share(percent(own.filter(isDefective).length / own.length))}`}{own.length < items.length && `. ${t.history.examples(items.length - own.length)}`}</p>}
          <p className="mt-1 text-muted">{t.history.local}</p>
        </div>
        {items.length > 0 && (
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn" onClick={() => download(new Blob(['\ufeff', inspectionsCsv(shown)], { type: 'text/csv' }), 'inspections.csv')}>{t.history.csv}</button>
            <button type="button" className="btn" onClick={() => setConfirming(true)}>{t.history.clear}</button>
          </div>
        )}
      </div>

      {unavailable && <Notice>{t.errors.storage}</Notice>}
      {use !== null && use > NEARLY_FULL && items.length > 0 && (
        <Notice action={<button type="button" className="btn" onClick={() => after(deleteOldest(FREE_COUNT))}>{t.history.freeUp(Math.min(FREE_COUNT, items.length))}</button>}>{t.history.full(percent(use))}</Notice>
      )}
      {confirming && (
        <Notice
          action={
            <div className="flex gap-3">
              <button type="button" className="btn btn-main" onClick={() => { setConfirming(false); after(clearInspections()) }}>{t.history.clear}</button>
              <button type="button" className="btn" autoFocus onClick={() => setConfirming(false)}>{t.history.cancel}</button>
            </div>
          }
        >
          {t.history.confirmClear}
        </Notice>
      )}

      {items.length === 0 ? (
        <div className="table-surface grid min-h-[50vh] place-content-center justify-items-center gap-4 p-6 text-center">
          <h2 className="text-3xl">{t.history.emptyTitle}</h2>
          <p>{t.history.emptyText}</p>
          <Link to="/inspect" className="btn btn-main [--bench:#fbfdfe] [--ink:#101b35]">{t.history.emptyAction}</Link>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3 lg:max-w-3xl">
            <Filter label={t.history.object} value={object} onChange={(v) => setFilter('object', v)} options={[['', t.history.all], ...objects]} />
            <Filter label={t.history.verdict} value={verdict} onChange={(v) => setFilter('verdict', v)} options={[['', t.history.all], ['defect', t.verdict.defect], ['ok', t.verdict.ok]]} />
            <Filter label={t.history.sort} value={sort} onChange={(v) => setFilter('sort', v)} options={[['newest', t.history.newest], ['oldest', t.history.oldest], ['highest', t.history.highest], ['lowest', t.history.lowest]]} />
          </div>
          {shown.length === 0 && <p>{t.history.noMatch} <button type="button" className="link min-h-11" onClick={() => setParams({}, { replace: true })}>{t.history.clearFilters}</button></p>}
          <ul className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 xl:grid-cols-5">
            {shown.map((item) => (
              <li key={item.id} className="min-w-0">
                <Link to={`/history/${item.id}`} className="block">
                  <BlobImage source={item.thumbnail} alt="" className="aspect-4/3 w-full bg-panel object-cover" />
                  <span className="mt-2 flex items-center gap-2 font-medium leading-tight"><VerdictMark defective={isDefective(item)} className="size-5" />{isDefective(item) ? t.verdict.defect : t.verdict.ok}</span>
                  <span className="num mt-1 block text-sm text-muted [overflow-wrap:anywhere]">{item.objectName}, {t.verdict.score.toLowerCase()} {number(item.score)}<br />{date(item.createdAt)}</span>
                </Link>
                <button type="button" className="link min-h-11 text-sm" aria-label={`${t.history.delete} ${item.fileName}`} onClick={() => after(deleteInspection(item.id))}>{t.history.delete}</button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

function Filter({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (value: string) => void }) {
  return (
    <label>
      <span className="mb-1 block text-sm text-muted">{label}</span>
      <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
      </select>
    </label>
  )
}
