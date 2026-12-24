import { useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { BlobImage } from '../components/BlobImage'
import { ModelProgress } from '../components/ModelProgress'
import { Notice } from '../components/Notice'
import { FileButton, useFileDrop } from '../components/PhotoInput'
import { PhotoShooter } from '../components/PhotoShooter'
import { TEACH_LIMITS as LIMITS } from '../config'
import type { LearnedObject } from '../inference/types'
import { useI18n } from '../i18n'
import { deleteObject, isQuotaError, renameObject, saveObject, type TaughtObject } from '../lib/db'
import { prepareFile, type PreparedImage } from '../lib/images'
import { engineErrorCode, enqueue, loadInspector } from '../lib/inspector'
import { useTaughtObjects } from '../lib/objects'
import { useModel } from '../lib/useModel'
import type { Problem } from '../lib/useTable'
import { useTitle } from '../lib/useTitle'

interface Photo {
  id: string
  source: Blob
  prepared: PreparedImage
}

type Phase =
  | { step: 'collect' }
  | { step: 'learning'; done: number; total: number }
  | { step: 'unusable'; usable: number; warnings: LearnedObject['warnings'] }
  | { step: 'learned'; object: TaughtObject; result: LearnedObject; saved: 'yes' | 'quota' | 'storage' }

export function Teach() {
  const { t, number, percent } = useI18n()
  useTitle(t.titles.teach)
  const model = useModel()
  const mine = useTaughtObjects()
  const [photos, setPhotos] = useState<Photo[]>([])
  const [phase, setPhase] = useState<Phase>({ step: 'collect' })
  const [problems, setProblems] = useState<Problem[]>([])
  const [tooMany, setTooMany] = useState(false)
  const [error, setError] = useState<ReturnType<typeof engineErrorCode> | null>(null)
  const [opening, setOpening] = useState(0)
  const [shooting, setShooting] = useState(false)
  const [name, setName] = useState('')
  // Counts photos being decoded too, so that two quick drops cannot pass the limit together.
  const taken = useRef(0)

  const add = async (files: Blob[]) => {
    if (phase.step !== 'collect') return
    const accepted = files.slice(0, Math.max(0, LIMITS.max - taken.current))
    taken.current += accepted.length
    if (accepted.length < files.length) setTooMany(true)
    // Learning waits for the photos that are still being opened.
    setOpening((n) => n + accepted.length)
    for (const source of accepted) {
      const id = crypto.randomUUID()
      const prepared = await prepareFile(source).catch(() => 'damaged' as const)
      setOpening((n) => n - 1)
      if (typeof prepared === 'string') {
        taken.current--
        setProblems((all) => [...all, { id, file: source instanceof File ? source.name : 'camera.jpg', kind: prepared }])
      } else setPhotos((all) => [...all, { id, source, prepared }])
    }
  }
  const over = useFileDrop((files) => void add(files))
  const remove = (id: string) => {
    taken.current--
    setTooMany(false)
    setPhotos((all) => all.filter((photo) => photo.id !== id))
  }

  const learn = async (event: FormEvent) => {
    event.preventDefault()
    if (photos.length < LIMITS.min || opening > 0) return
    setShooting(false)
    setError(null)
    setPhase({ step: 'learning', done: 0, total: photos.length })
    try {
      const inspector = await loadInspector()
      const result = await enqueue(() => inspector.learn(photos.map((p) => p.source), ({ done, total }) => setPhase({ step: 'learning', done, total })))
      // Copies and blurred photos would give a threshold near zero, or one that means nothing.
      const useless = new Set(result.warnings.filter((w) => w.kind === 'duplicate' || w.kind === 'blurry').map((w) => w.index))
      const usable = photos.length - useless.size
      if (usable < LIMITS.min) return setPhase({ step: 'unusable', usable, warnings: result.warnings })
      const first = photos[0]!.prepared
      const object: TaughtObject = {
        id: `taught-${crypto.randomUUID()}`,
        name: name.trim(),
        createdAt: Date.now(),
        bank: result.bank,
        // Copies teach nothing, and the threshold leaves them out.
        photoCount: photos.length - result.warnings.filter((w) => w.kind === 'duplicate').length,
        thumbnail: first.thumbnail,
        aspect: first.width / first.height,
      }
      let saved: 'yes' | 'quota' | 'storage' = 'yes'
      try {
        await saveObject(object)
        await mine.reload()
      } catch (reason) {
        saved = isQuotaError(reason) ? 'quota' : 'storage'
      }
      setPhase({ step: 'learned', object, result, saved })
    } catch (reason) {
      setError(engineErrorCode(reason))
      setPhase({ step: 'collect' })
    }
  }

  const restart = () => {
    setPhotos([])
    taken.current = 0
    setName('')
    setPhase({ step: 'collect' })
  }

  const missing = LIMITS.min - photos.length
  const advice = missing > 0 ? t.teach.more(missing) : photos.length < LIMITS.recommended ? t.teach.enough : t.teach.ready
  const warnings = phase.step === 'learned' ? phase.result.warnings : phase.step === 'unusable' ? phase.warnings : []
  const toCheck = warnings.length > 0 && (
    <div>
      <h3 className="text-base">{t.teach.warnings}</h3>
      <ul className="mt-2 space-y-2">{warnings.map((w) => <li key={`${w.index}-${w.kind}`}><strong>{t.teach.photo(w.index + 1)}.</strong> {t.teach[w.kind]}</li>)}</ul>
    </div>
  )

  return (
    <div className="space-y-8">
      <div className="max-w-3xl">
        <h1 className="text-4xl sm:text-5xl">{t.teach.title}</h1>
        <p className="mt-4 text-lg">{t.teach.intro}</p>
      </div>

      {model.error && <Notice action={<button type="button" className="btn" onClick={model.retry}>{t.inspect.retry}</button>}>{t.errors[model.error]}</Notice>}
      {error && <Notice onDismiss={() => setError(null)}>{t.errors[error]}</Notice>}
      {tooMany && <Notice onDismiss={() => setTooMany(false)}>{t.teach.tooMany}</Notice>}
      {problems.map((p) => <Notice key={p.id} onDismiss={() => setProblems((all) => all.filter((x) => x.id !== p.id))}>{t.errors[p.kind](p.file)}</Notice>)}

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-4">
          {shooting && phase.step === 'collect' && <PhotoShooter count={t.teach.count(photos.length)} onPhoto={(blob) => void add([blob])} onClose={() => setShooting(false)} />}
          <div className={`table-surface min-h-80 p-3 sm:p-6 ${over ? 'outline-3 -outline-offset-12 outline-dashed outline-[#101b35]' : ''}`}>
            <ol className="grid grid-cols-3 gap-3 sm:grid-cols-5">
              {photos.map((photo, index) => {
                const issues = warnings.filter((w) => w.index === index)
                return (
                  <li key={photo.id} className="min-w-0">
                    <BlobImage source={photo.prepared.thumbnail} alt={t.teach.photo(index + 1)} className={`aspect-4/3 w-full object-cover ${issues.length ? 'outline-3 outline-dashed outline-[#101b35]' : ''}`} />
                    {phase.step === 'collect' ? <button type="button" className="link min-h-11 text-sm" aria-label={t.teach.remove(index + 1)} onClick={() => remove(photo.id)}>{t.teach.delete}</button> : <span className="num block py-2 text-sm">{index + 1}</span>}
                  </li>
                )
              })}
              {/* Empty places on the table show how many photos are still wanted. */}
              {phase.step === 'collect' && Array.from({ length: Math.max(0, LIMITS.recommended - photos.length) }, (_, i) => (
                <li key={`empty-${i}`} aria-hidden="true" className="num grid aspect-4/3 place-items-center border border-dashed border-[#6b7890] text-[#46536c]">{photos.length + i + 1}</li>
              ))}
            </ol>
            {phase.step === 'collect' && <p className="mt-6">{over ? t.inspect.dropNow : t.teach.dropHint}</p>}
          </div>
        </div>

        <div className="space-y-6">
          {!model.ready && !model.error && <ModelProgress progress={model.progress} />}
          {phase.step === 'collect' && (
            <form className="space-y-5" onSubmit={(event) => void learn(event)}>
              <div aria-live="polite">
                <p className="num text-xl font-semibold">{t.teach.count(photos.length)}</p>
                <p className="text-muted">{advice}</p>
              </div>
              <div className="flex flex-wrap gap-3">
                <FileButton label={t.teach.add} main={missing > 0} onFiles={(files) => void add(files)} />
                {!shooting && <button type="button" className="btn" onClick={() => setShooting(true)}>{t.teach.camera}</button>}
              </div>
              <label className="block">
                <span className="mb-1 block text-sm text-muted">{t.teach.name}</span>
                <input className="field" required pattern=".*\S.*" maxLength={60} value={name} placeholder={t.teach.namePlaceholder} onChange={(e) => setName(e.target.value)} />
              </label>
              <button type="submit" className="btn btn-main w-full" disabled={missing > 0 || opening > 0}>{t.teach.learn}</button>
            </form>
          )}
          {phase.step === 'learning' && (
            <div role="status">
              <p className="num text-xl font-semibold">{t.teach.learning(percent(phase.done / phase.total))}</p>
              <div className="mt-3 h-1 overflow-hidden bg-line"><div className="h-full origin-left bg-ink transition-transform duration-200" style={{ transform: `scaleX(${phase.done / phase.total})` }} /></div>
            </div>
          )}
          {phase.step === 'unusable' && (
            <div className="space-y-5">
              <div role="alert"><h2 className="text-2xl">{t.teach.unusableTitle}</h2><p className="mt-3">{t.teach.unusable(phase.usable)}</p></div>
              {toCheck}
              <button type="button" className="btn btn-main" onClick={() => setPhase({ step: 'collect' })}>{t.teach.redo}</button>
            </div>
          )}
          {phase.step === 'learned' && (
            <div className="space-y-5">
              <div role="status"><h2 className="text-2xl">{t.teach.learnedTitle(phase.object.name)}</h2></div>
              <p className="num">{t.verdict.threshold} {number(phase.result.threshold)}. {t.teach.thresholdNote(phase.object.photoCount)}</p>
              {phase.saved !== 'yes' && <Notice>{phase.saved === 'quota' ? t.teach.unsaved : t.errors.storage}</Notice>}
              {toCheck}
              <div className="flex flex-wrap gap-3">
                {phase.saved === 'yes' && <Link className="btn btn-main" to={`/inspect?object=${phase.object.id}`}>{t.teach.test}</Link>}
                <button type="button" className="btn" onClick={() => setPhase({ step: 'collect' })}>{t.teach.redo}</button>
                <button type="button" className="btn" onClick={restart}>{t.teach.another}</button>
              </div>
            </div>
          )}
        </div>
      </div>

      <section className="border-t border-line pt-8">
        <h2 className="text-2xl">{t.teach.mine}</h2>
        {mine.unavailable && <p className="mt-3">{t.errors.storage}</p>}
        {mine.objects?.length === 0 && !mine.unavailable && <p className="mt-3 text-muted">{t.teach.noneYet}</p>}
        <ul className="mt-4 divide-y divide-line">
          {mine.objects?.map((object) => <TaughtRow key={object.id} object={object} onChange={mine.reload} />)}
        </ul>
      </section>
    </div>
  )
}

function TaughtRow({ object, onChange }: { object: TaughtObject; onChange: () => Promise<void> }) {
  const { t, date } = useI18n()
  const [mode, setMode] = useState<'view' | 'rename' | 'delete'>('view')
  const [name, setName] = useState(object.name)
  const finish = (action: Promise<void>) => {
    setMode('view')
    void action.then(onChange, onChange)
  }
  return (
    <li className="flex flex-wrap items-center gap-4 py-4">
      <BlobImage source={object.thumbnail} alt="" className="h-15 w-20 object-cover" />
      {mode === 'rename' ? (
        <form className="flex flex-1 flex-wrap gap-3" onSubmit={(e) => { e.preventDefault(); finish(renameObject(object.id, name.trim())) }}>
          <input className="field max-w-xs" autoFocus required pattern=".*\S.*" maxLength={60} aria-label={t.teach.name} value={name} onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="btn btn-main">{t.teach.save}</button>
          <button type="button" className="btn" onClick={() => { setName(object.name); setMode('view') }}>{t.history.cancel}</button>
        </form>
      ) : mode === 'delete' ? (
        <div role="alert" className="flex flex-1 flex-wrap items-center gap-3">
          <p className="mr-auto">{t.teach.confirmDelete(object.name)}</p>
          <button type="button" className="btn btn-main" onClick={() => finish(deleteObject(object.id))}>{t.teach.delete}</button>
          <button type="button" className="btn" autoFocus onClick={() => setMode('view')}>{t.history.cancel}</button>
        </div>
      ) : (
        <>
          <div className="mr-auto min-w-40">
            <p className="font-semibold [overflow-wrap:anywhere]">{object.name}</p>
            <p className="num text-sm text-muted">{t.teach.from(object.photoCount)}, {date(object.createdAt)}</p>
          </div>
          <Link className="btn" to={`/inspect?object=${object.id}`}>{t.teach.use}</Link>
          <button type="button" className="btn" onClick={() => setMode('rename')}>{t.teach.rename}</button>
          <button type="button" className="btn" onClick={() => setMode('delete')}>{t.teach.delete}</button>
        </>
      )}
    </li>
  )
}
