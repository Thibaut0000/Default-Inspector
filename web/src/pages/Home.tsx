import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Compare } from '../components/Compare'
import { HeatmapCanvas } from '../components/Heatmap'
import { SampleImage } from '../components/SampleImage'
import { VerdictTitle } from '../components/Verdict'
import { AUTHOR, TEACH_LIMITS } from '../config'
import { useI18n } from '../i18n'
import { detected, displayCopy, heroSample } from '../lib/hero'
import { loadFloatMap, loadIndexMap, useManifest, type Manifest, type ManifestObject, type Sample } from '../lib/manifest'
import { useMetrics, type Metrics } from '../lib/metrics'
import { useTitle } from '../lib/useTitle'

const PatchExplainer = lazy(() => import('../components/PatchExplainer'))

interface Pick {
  object: ManifestObject
  sample: Sample
  index: number
}

function picks(manifest: Manifest) {
  const all = manifest.objects.flatMap((object) => object.samples.map((sample, index) => ({ object, sample, index })))
  const opening = heroSample(manifest)
  const hero = opening && all.find((p) => p.sample === opening.sample)
  // One example per object while there are enough objects, a healthy one in the middle.
  const examples: Pick[] = []
  for (const [slot, label] of (['anomaly', 'normal', 'anomaly'] as const).entries()) {
    const object = manifest.objects[slot % Math.max(1, manifest.objects.length)]
    const found = all.find((p) => p.object === object && p.sample.label === label && p !== hero && !examples.includes(p))
    if (found) examples.push(found)
  }
  return { hero, examples, all }
}

function useSampleData(sample: Sample | undefined) {
  const [data, setData] = useState<{ distances: Float32Array; nearest: Uint32Array } | null>(null)
  useEffect(() => {
    if (!sample?.map || !sample.nearest) return
    let live = true
    Promise.all([loadFloatMap(sample.map), loadIndexMap(sample.nearest)]).then(
      ([distances, nearest]) => live && setData({ distances, nearest }),
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [sample])
  return data
}

export function Home() {
  const { t, pick, number } = useI18n()
  useTitle(t.titles.home)
  const state = useManifest()
  const metrics = useMetrics()
  const chosen = useMemo(() => (state.status === 'ready' ? picks(state.manifest) : null), [state])
  const hero = chosen?.hero
  const data = useSampleData(hero?.sample)

  return (
    <div className="space-y-24 sm:space-y-36">
      <section className="grid items-center gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] lg:grid-rows-[auto_auto]">
        <h1 className="text-4xl sm:text-5xl lg:col-start-2 lg:self-end xl:text-6xl">{t.home.lead}</h1>
        <figure className="lg:col-start-1 lg:row-span-2 lg:row-start-1">
          {hero ? (
            <>
              <Compare photo={hero.sample.file} alt={`${t.map.alt}: ${pick(hero.object.name)}`} patchMap={data?.distances ?? null} score={hero.sample.score!} threshold={hero.object.threshold} />
              <figcaption className="mt-4 flex flex-wrap items-center justify-between gap-x-8 gap-y-2">
                <VerdictTitle score={hero.sample.score!} threshold={hero.object.threshold} />
                <span className="num text-sm text-muted">{t.home.scoreLine(number(hero.sample.score!), number(hero.object.threshold))}<br />{t.home.caption(pick(hero.object.name))}</span>
              </figcaption>
            </>
          ) : (
            <div className="table-surface grid place-items-center p-6 text-center" style={{ aspectRatio: __HERO_ASPECT__ }}>{state.status !== 'loading' && <p>{t.home.pending}</p>}</div>
          )}
        </figure>
        <div className="flex flex-col gap-6 lg:col-start-2 lg:self-start">
          <p className="max-w-prose text-lg max-lg:order-last">{t.home.sub}</p>
          <div className="flex flex-wrap items-center gap-6">
            <Link to={hero ? `/inspect?object=${hero.object.id}&sample=${hero.index}` : '/inspect'} className="btn btn-main px-7 text-lg">{t.home.cta}</Link>
            <a href="#how" className="link inline-flex min-h-11 items-center">{t.home.how}</a>
          </div>
        </div>
      </section>

      {chosen && chosen.examples.length > 0 && (
        <section>
          <h2 className="text-3xl sm:text-4xl">{t.home.examplesTitle}</h2>
          <ul className="mt-8 grid gap-6 sm:grid-cols-3">
            {chosen.examples.map(({ object, sample, index }) => (
              <li key={sample.file}>
                <Link to={`/inspect?object=${object.id}&sample=${index}`} className="group block">
                  <SampleImage file={sample.file} alt="" sizes="(min-width: 640px) 30vw, 92vw" loading="lazy" className="aspect-4/3 w-full object-cover" />
                  <span className="mt-3 block text-lg font-semibold leading-tight">{pick(object.name)}</span>
                  <span className="text-muted">{sample.label === 'normal' ? t.inspect.exampleGood : t.inspect.exampleBad}</span>
                  <span className="link mt-1 block">{t.home.open}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <TeachSection photos={chosen?.all.filter((p) => p.object === hero?.object && p.sample.label === 'normal').map((p) => p.sample.file) ?? []} hero={hero} distances={data?.distances ?? null} />

      <section id="how" className="scroll-mt-6">
        <h2 className="text-3xl sm:text-5xl">{t.home.howTitle}</h2>
        {hero && data ? (
          <WhenNear>
          <Suspense fallback={<div className="min-h-dvh" />}>
            <PatchExplainer photo={displayCopy(hero.sample.file, 960)} aspect={__HERO_ASPECT__} threshold={hero.object.threshold} bankSize={hero.object.patches} distances={data.distances} nearest={data.nearest} />
          </Suspense>
          </WhenNear>
        ) : (
          <ol className="mt-8 grid gap-8 sm:grid-cols-3">{t.home.howSteps.map(([title, text]) => <li key={title}><h3 className="text-xl">{title}</h3><p className="mt-2">{text}</p></li>)}</ol>
        )}
        <p className="mt-6 text-muted">{t.home.howPaper}</p>
      </section>

      <Results metrics={metrics} all={chosen?.all ?? []} />

      <section className="grid gap-x-12 gap-y-6 lg:grid-cols-[1fr_2fr]">
        <h2 className="text-3xl sm:text-4xl">{t.home.limitsTitle}</h2>
        <ul className="divide-y divide-line border-y border-line text-lg">{t.home.limits.map((limit) => <li key={limit} className="py-4">{limit}</li>)}</ul>
      </section>

      <section className="grid gap-x-12 gap-y-6 lg:grid-cols-[1fr_2fr]">
        <h2 className="text-3xl sm:text-4xl">{t.home.authorTitle}</h2>
        <div>
          <p className="max-w-prose text-lg">{t.home.author}</p>
          <p className="mt-3 flex flex-wrap gap-x-6">
            {AUTHOR.github && <a className="link inline-flex min-h-11 items-center" href={AUTHOR.github}>GitHub</a>}
            {AUTHOR.linkedin && <a className="link inline-flex min-h-11 items-center" href={AUTHOR.linkedin}>LinkedIn</a>}
            {AUTHOR.email && <a className="link inline-flex min-h-11 items-center" href={`mailto:${AUTHOR.email}`}>{AUTHOR.email}</a>}
          </p>
        </div>
      </section>
    </div>
  )
}

function TeachSection({ photos, hero, distances }: { photos: string[]; hero: Pick | undefined; distances: Float32Array | null }) {
  const { t } = useI18n()
  const visuals: ReactNode[] = [
    <div key="slots" className="grid w-full grid-cols-5 gap-1.5">
      {Array.from({ length: TEACH_LIMITS.recommended }, (_, i) => photos[i] ? <SampleImage key={i} file={photos[i]} alt="" sizes="80px" loading="lazy" className="aspect-square w-full object-cover" /> : <span key={i} className="num grid aspect-square place-items-center border border-dashed border-[#6b7890] text-sm text-[#46536c]">{i + 1}</span>)}
    </div>,
    <svg key="memory" viewBox="0 0 200 80" className="w-full"><defs><pattern id="cells" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill="#3f5a8a" /></pattern></defs><rect width="200" height="80" fill="url(#cells)" /></svg>,
    hero && distances && (
      <div key="map" className="relative h-full w-full"><SampleImage file={hero.sample.file} alt="" sizes="(min-width: 640px) 28vw, 85vw" loading="lazy" className="absolute inset-0 h-full w-full" /><HeatmapCanvas map={distances} threshold={hero.object.threshold} opacity={0.68} /></div>
    ),
  ]
  return (
    <section>
      <div className="grid gap-x-12 gap-y-6 lg:grid-cols-2 lg:items-end">
        <h2 className="text-3xl sm:text-5xl">{t.home.teachTitle}</h2>
        <p className="max-w-prose text-lg">{t.home.teachText}</p>
      </div>
      {/* One long table, three stations. */}
      <ol className="table-surface mt-10 grid sm:grid-cols-3">
        {t.home.teachSteps.map(([title, text], index) => (
          <li key={index} className="border-[#b4bfca] p-5 not-first:border-t sm:p-7 sm:not-first:border-l sm:not-first:border-t-0">
            <div className="flex items-center" style={{ aspectRatio: __HERO_ASPECT__ }} aria-hidden="true">{visuals[index]}</div>
            <h3 className="mt-6 text-xl">{title}</h3>
            <p className="mt-2">{text}</p>
          </li>
        ))}
      </ol>
      <Link to="/teach" className="btn btn-main mt-8 px-7 text-lg">{t.home.teachCta}</Link>
    </section>
  )
}

function Results({ metrics, all }: { metrics: Metrics | null | undefined; all: Pick[] }) {
  const { t, pick, number } = useI18n()
  const measured = metrics?.categories.some((c) => typeof c.falseAlarmRate === 'number')
  const columns = [...(['imageAuroc', 'pixelAuroc', 'aupro', 'precision', 'recall'] as const), ...(measured ? (['falseAlarmRate'] as const) : [])]
  const names = new Map(metrics?.categories.map((c) => [c.id, pick(c.name)]))
  const found = all.filter((p) => detected(p.object, p.sample)).at(-1)
  const cleared = all.find((p) => p.sample.label === 'normal' && p.sample.score !== null && p.sample.score <= p.object.threshold)
  const cases = [
    ...[found, cleared].flatMap((p) => (p ? [{ file: p.sample.file, name: pick(p.object.name), score: p.sample.score!, threshold: p.object.threshold, title: p === found ? t.home.success : t.home.cleared }] : [])),
    ...(metrics?.failures ?? []).slice(0, 6).map((f) => ({ file: f.file, name: names.get(f.id) ?? f.id, score: f.score, threshold: f.threshold, title: f.label === 'anomaly' ? t.home.missed : t.home.falseAlarm })),
  ]
  return (
    <section>
      <h2 className="text-3xl sm:text-5xl">{t.home.resultsTitle}</h2>
      {metrics === null && <><p className="mt-6 text-2xl font-semibold">{t.home.evaluating}</p><p className="mt-2 text-muted">{t.home.evaluatingText}</p></>}
      {metrics && (
        <>
          <p className="mt-5 max-w-prose text-lg">{t.home.resultsText} {metrics.categories.length < 12 && t.home.partial(metrics.categories.length)} {t.home.demoChoice}</p>
          <div className="mt-8 overflow-x-auto" tabIndex={0} role="region" aria-label={t.home.resultsTitle}>
            <table className="num w-full min-w-[44rem] text-left text-lg">
              <thead><tr className="border-b-2 border-ink align-bottom text-base"><th scope="col" className="py-3 pr-4 font-medium">{t.home.cols.object}</th>{columns.map((c) => <th key={c} scope="col" className="py-3 pl-4 text-right font-medium">{t.home.cols[c]}</th>)}</tr></thead>
              <tbody>
                {metrics.categories.map((c) => (
                  <tr key={c.id} className="border-b border-line">
                    <th scope="row" className="py-3 pr-4 font-semibold">{pick(c.name)}{c.inDemo && <span className="font-normal text-muted">, {t.home.inDemo}</span>}</th>
                    {columns.map((key) => <td key={key} className="py-3 pl-4 text-right">{typeof c[key] === 'number' ? number(c[key], 3) : 'n/a'}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <SmallTables metrics={metrics} names={names} />
          <h3 className="mt-14 text-2xl">{t.home.casesTitle}</h3>
          <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4">
            {cases.map((c) => (
              <li key={c.file}>
                <SampleImage file={c.file} alt="" sizes="(min-width: 1024px) 23vw, 45vw" loading="lazy" className="aspect-4/3 w-full object-cover" />
                <p className="mt-3 text-lg font-semibold leading-tight">{c.title}</p>
                <p className="num text-muted">{c.name}<br />{t.home.scoreLine(number(c.score), number(c.threshold))}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

/** Mounts its children shortly before they scroll into view, to keep the opening light. */
function WhenNear({ children }: { children: ReactNode }) {
  const [near, setNear] = useState(false)
  const watch = useCallback((element: HTMLDivElement) => {
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && setNear(true), { rootMargin: '800px' })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return near ? children : <div ref={watch} className="min-h-[200vh]" />
}

/** What a few photos are worth, and how the light model compares with heavier ones. Each table waits for its figures. */
function SmallTables({ metrics, names }: { metrics: Metrics; names: Map<string, string> }) {
  const { t, number, percent } = useI18n()
  const few = metrics.fewShot ?? []
  const studied = new Set(few.map((f) => f.id)).size
  const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length
  const averages = [...new Set(few.map((f) => f.shots))].sort((a, b) => a - b).map((shots) => {
    const group = few.filter((f) => f.shots === shots)
    return [`${shots}`, number(mean(group.map((f) => f.imageAurocMean)), 3), percent(mean(group.map((f) => f.recallMean))), percent(mean(group.map((f) => f.falseAlarmRateMean)))]
  })
  const compared = metrics.comparisons ?? []
  // A version is shown once it covers every object, so that the means compare.
  const versions = ([['resnet18', 'ResNet18'], ['resnet18_full', t.home.fullBank], ['wide_resnet50', 'WideResNet50']] as const)
    .map(([id, label]) => ({ id, label, values: compared.flatMap((c) => c[id]?.imageAuroc ?? []) }))
    .filter((v) => v.values.length === compared.length)
  const [aupro, auproFull] = (['resnet18', 'resnet18_full'] as const).map((id) => mean(compared.map((c) => c[id]?.aupro ?? NaN)))
  const { imageAuroc, recall, falseAlarmRate, object } = t.home.cols
  return (
    <>
      {few.length > 0 && (
        <div className="mt-14 max-w-4xl">
          <h3 className="text-2xl">{t.home.fewShotTitle}</h3>
          <p className="mt-3 max-w-prose">{t.home.fewShotText} {studied < 12 && t.home.fewShotPartial(studied)}</p>
          <SmallTable label={t.home.fewShotTitle} head={[t.home.shots, imageAuroc, recall, falseAlarmRate]} rows={averages} />
          <details className="mt-4">
            <summary className="link inline-flex min-h-11 items-center">{t.home.fewShotDetail}</summary>
            <SmallTable
              label={t.home.fewShotDetail}
              head={[object, t.home.shots, imageAuroc, recall, falseAlarmRate]}
              rows={few.map((f) => [names.get(f.id) ?? f.id, `${f.shots}`, `${number(f.imageAurocMean, 3)} ± ${number(f.imageAurocStd, 3)}`, `${percent(f.recallMean)} ± ${percent(f.recallStd)}`, `${percent(f.falseAlarmRateMean)} ± ${percent(f.falseAlarmRateStd)}`])}
            />
          </details>
        </div>
      )}
      {compared.length > 0 && versions.length > 1 && (
        <div className="mt-14 max-w-4xl">
          <h3 className="text-2xl">{t.home.compareTitle}</h3>
          <p className="mt-3 max-w-prose">{t.home.compareText} {versions.some((v) => v.id === 'wide_resnet50') && t.home.compareWide} {aupro && auproFull ? t.home.compareFull(number(aupro, 3), number(auproFull, 3)) : null}</p>
          <SmallTable
            label={t.home.compareTitle}
            head={[object, ...versions.map((v) => v.label)]}
            rows={[...compared.map((c, i) => [names.get(c.id) ?? c.id, ...versions.map((v) => number(v.values[i]!, 3))]), [t.home.average, ...versions.map((v) => number(mean(v.values), 3))]]}
          />
        </div>
      )}
    </>
  )
}

function SmallTable({ label, head, rows }: { label: string; head: string[]; rows: string[][] }) {
  return (
    <div className="mt-5 overflow-x-auto" tabIndex={0} role="region" aria-label={label}>
      <table className={`num w-full text-left ${head.length > 3 ? 'min-w-[30rem]' : ''}`}>
        <thead><tr className="border-b-2 border-ink align-bottom">{head.map((h, i) => <th key={h} scope="col" className={`py-2 font-medium ${i ? 'pl-4 text-right' : ''}`}>{h}</th>)}</tr></thead>
        <tbody>{rows.map(([name, ...cells]) => <tr key={`${name}-${cells[0]}`} className="border-b border-line"><th scope="row" className="py-2 font-semibold">{name}</th>{cells.map((cell, i) => <td key={i} className="py-2 pl-4 text-right">{cell}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}
