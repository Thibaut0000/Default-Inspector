import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { BlobImage } from '../components/BlobImage'
import { LiveInspector } from '../components/LiveInspector'
import { ModelProgress } from '../components/ModelProgress'
import { Notice } from '../components/Notice'
import { FileButton, useFileDrop } from '../components/PhotoInput'
import { ResultPanel, type MapSettings } from '../components/ResultPanel'
import { SampleImage } from '../components/SampleImage'
import { Stage } from '../components/Stage'
import { VerdictMark } from '../components/Verdict'
import { useI18n } from '../i18n'
import { publicUrl, type Sample } from '../lib/manifest'
import { chooseObject, useObjects, type InspectableObject } from '../lib/objects'
import { useModel } from '../lib/useModel'
import { useTable, type TableItem } from '../lib/useTable'
import { useTitle } from '../lib/useTitle'

const FREE_COUNT = 20

export function Inspect() {
  const { t } = useI18n()
  useTitle(t.titles.inspect)
  const [params, setParams] = useSearchParams()
  const { objects, ready, manifestFailed } = useObjects()
  const model = useModel()
  const table = useTable()
  const [live, setLive] = useState(false)
  const [settings, setSettings] = useState<MapSettings>({ opacity: 0.6, outline: true })
  const [sampleFailed, setSampleFailed] = useState(false)

  const object = chooseObject(objects, params.get('object'), ready)
  const { selected } = table

  // Photos given before the objects are known wait for them.
  const waiting = useRef<File[]>([])
  const addFiles = (files: File[]) => {
    if (!object) {
      waiting.current.push(...files)
      return
    }
    setLive(false)
    void table.add(files.map((file) => ({ blob: file, name: file.name || 'clipboard.png' })), object)
  }
  const over = useFileDrop(addFiles)

  const flushWaiting = useEffectEvent(() => {
    if (waiting.current.length) addFiles(waiting.current.splice(0))
  })
  const known = object !== undefined
  useEffect(() => {
     
    if (known) flushWaiting()
  }, [known])

  const openSample = async (target: InspectableObject, sample: Sample) => {
    setSampleFailed(false)
    try {
      const response = await fetch(publicUrl(sample.file))
      if (!response.ok) throw new Error('Example unavailable')
      const name = sample.file.split('/').pop()!
      await table.add([{ blob: await response.blob(), name }], target, true)
    } catch {
      setSampleFailed(true)
    }
  }

  // Links from the home page carry the example to open. It is opened once, then dropped from the address.
  const opened = useRef(false)
  const openFromLink = useEffectEvent(() => {
    const index = params.get('sample')
    if (opened.current || !object || index === null) return
    opened.current = true
    const sample = object.samples[Number(index)]
    setParams({ object: object.id }, { replace: true })
    if (sample) void openSample(object, sample)
  })
  useEffect(() => {
    // Runs once, to turn a link into an action.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (ready) openFromLink()
  }, [ready])

  const switchObject = (id: string) => {
    const next = objects.find((o) => o.id === id)
    if (!next) return
    setParams({ object: id }, { replace: true })
    // The visitor's own photo is inspected again with the new object. An example belongs to its object.
    if (selected?.isSample) table.select(null)
    else if (selected) void table.run(selected, next)
  }

  const provided = objects.filter((o) => !o.taught)
  const taught = objects.filter((o) => o.taught)

  return (
    <div className="space-y-6">
      <h1 className="sr-only">{t.inspect.title}</h1>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <label className="w-full sm:w-72">
          <span className="mb-1 block text-sm text-muted">{t.inspect.object}</span>
          <select className="field" value={object?.id ?? ''} disabled={!object} onChange={(e) => switchObject(e.target.value)}>
            <optgroup label={t.inspect.provided}>{provided.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</optgroup>
            {taught.length > 0 && <optgroup label={t.inspect.yours}>{taught.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</optgroup>}
          </select>
        </label>
        <Link className="link inline-flex min-h-11 items-center" to="/teach">{t.inspect.teachNew}</Link>
        {(selected || live) && object && (
          <div className="flex flex-wrap gap-3 sm:ml-auto">
            <FileButton label={t.inspect.another} onFiles={addFiles} />
            {!live && <button type="button" className="btn" onClick={() => setLive(true)}>{t.inspect.camera}</button>}
          </div>
        )}
      </div>

      {manifestFailed && <Notice>{t.errors.manifest}</Notice>}
      {model.error && <Notice action={<button type="button" className="btn" onClick={model.retry}>{t.inspect.retry}</button>}>{t.errors[model.error]}</Notice>}
      {sampleFailed && <Notice onDismiss={() => setSampleFailed(false)}>{t.errors.manifest}</Notice>}
      {table.problems.map((p) => <Notice key={p.id} onDismiss={() => table.dismissProblem(p.id)}>{t.errors[p.kind](p.file)}</Notice>)}
      {table.storage && (
        <Notice onDismiss={table.dismissStorage} action={table.storage === 'quota' && <button type="button" className="btn" onClick={() => void table.freeSpace(FREE_COUNT)}>{t.history.freeUp(FREE_COUNT)}</button>}>
          {t.errors[table.storage]}
        </Notice>
      )}

      {live && object ? (
        <LiveInspector
          key={object.id}
          object={object}
          onClose={() => setLive(false)}
          onKeep={({ canvas, result, elapsedMs }, threshold) => {
            setLive(false)
            void table.addAnalysed(canvas, 'camera.jpg', object, result, elapsedMs, threshold)
          }}
        />
      ) : (
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="min-w-0 space-y-4">
            {selected ? <SelectedStage item={selected} settings={settings} /> : (
              <div className={`table-surface grid min-h-[min(60vh,34rem)] place-content-center justify-items-center gap-5 p-6 text-center ${over ? 'outline-3 -outline-offset-12 outline-dashed outline-[#101b35]' : ''}`}>
                <h2 className="text-3xl sm:text-4xl">{over ? t.inspect.dropNow : t.inspect.dropTitle}</h2>
                <p className="max-w-md">{t.inspect.dropHint}</p>
                <div className="flex flex-wrap justify-center gap-3 [--bench:#fbfdfe] [--control:#6b7890] [--ink:#101b35]">
                  <FileButton main label={t.inspect.choose} onFiles={addFiles} />
                  <button type="button" className="btn" disabled={!object} onClick={() => setLive(true)}>{t.inspect.camera}</button>
                </div>
              </div>
            )}
            {table.items.length > 0 && <FilmStrip items={table.items} selectedId={selected?.id ?? null} onSelect={table.select} />}
          </div>

          <div className="space-y-8">
            {!model.ready && !model.error && <ModelProgress progress={model.progress} />}
            {selected?.inspection && (
              <ResultPanel item={selected.inspection} settings={settings} onSettings={setSettings} onThreshold={(value) => table.setThreshold(selected, value)}>
                <button type="button" className="btn" onClick={() => table.remove(selected.id)}>{t.inspect.remove}</button>
              </ResultPanel>
            )}
            {selected && !selected.inspection && (
              <div role="status" className="space-y-4">
                <p className="text-2xl font-semibold">{selected.status === 'failed' ? t.inspect.failed : selected.status === 'running' ? t.inspect.running : t.inspect.queued}</p>
                {selected.error && <p>{t.errors[selected.error]}</p>}
                <div className="flex flex-wrap gap-3">
                  {selected.status === 'failed' && object && <button type="button" className="btn btn-main" onClick={() => void table.run(selected, object)}>{t.inspect.retry}</button>}
                  <button type="button" className="btn" onClick={() => table.remove(selected.id)}>{t.inspect.remove}</button>
                </div>
              </div>
            )}
            {selected?.inspection?.engine === 'wasm' && <p className="text-sm text-muted">{t.inspect.wasmNote}</p>}
            {object && <Examples object={object} onOpen={(sample) => void openSample(object, sample)} />}
          </div>
        </div>
      )}
    </div>
  )
}

function SelectedStage({ item, settings }: { item: TableItem; settings: MapSettings }) {
  const { t } = useI18n()
  const { prepared, inspection } = item
  return (
    <Stage
      key={inspection?.id ?? item.id}
      image={prepared.image}
      alt={`${t.map.alt}: ${item.name}`}
      width={prepared.width}
      height={prepared.height}
      view={inspection}
      opacity={settings.opacity}
      outline={settings.outline}
      scanning={item.status === 'running'}
      reveal={item.fresh}
    />
  )
}

function FilmStrip({ items, selectedId, onSelect }: { items: TableItem[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const { t } = useI18n()
  return (
    <ul aria-label={t.inspect.photos} className="flex gap-3 overflow-x-auto p-1">
      {items.map((item) => {
        const { inspection } = item
        const defective = inspection ? inspection.score > inspection.threshold : false
        const state = inspection ? (defective ? t.verdict.defect : t.verdict.ok) : item.status === 'failed' ? t.inspect.failed : item.status === 'running' ? t.inspect.running : t.inspect.queued
        return (
          <li key={item.id} className="shrink-0">
            <button type="button" aria-pressed={item.id === selectedId} aria-label={`${item.name}, ${state}`} onClick={() => onSelect(item.id)} className={`relative block size-20 border-2 ${item.id === selectedId ? 'border-ink' : 'border-transparent'}`}>
              <BlobImage source={item.prepared.thumbnail} alt="" className="h-full w-full object-cover" />
              {inspection && <span className="absolute bottom-1 right-1 bg-panel p-0.5"><VerdictMark defective={defective} className="size-5" /></span>}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function Examples({ object, onOpen }: { object: InspectableObject; onOpen: (sample: Sample) => void }) {
  const { t } = useI18n()
  return (
    <section className="space-y-3 border-t border-line pt-5">
      <h2 className="text-lg">{t.inspect.examples}</h2>
      {object.taught ? <p className="text-muted">{t.inspect.noExamples}</p> : (
        <ul className="grid grid-cols-3 gap-2">
          {object.samples.map((sample) => (
            <li key={sample.file}>
              <button type="button" className="block w-full text-left text-sm" onClick={() => onOpen(sample)}>
                <SampleImage file={sample.file} alt="" sizes="(min-width: 1024px) 110px, 30vw" loading="lazy" className="aspect-4/3 w-full object-cover" />
                <span className="mt-1 block leading-tight">{sample.label === 'normal' ? t.inspect.exampleGood : t.inspect.exampleBad}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-muted">{t.inspect.onlyKnows(object.name)}</p>
    </section>
  )
}
