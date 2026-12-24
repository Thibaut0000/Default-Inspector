import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, useInView, useReducedMotion } from 'motion/react'
import { useI18n } from '../i18n'
import { inferno, relativeHeat } from '../lib/heatmap'

const GRID = 28
const WIDTH = 1000
const COLUMNS = 200
const CELL = WIDTH / COLUMNS

interface Props {
  photo: string
  aspect: number
  threshold: number
  bankSize: number
  distances: Float32Array
  /** Index in the memory of the closest vector, for each of the 784 patches. */
  nearest: Uint32Array
}

/**
 * The three steps of PatchCore on a real photo. Every position, link and colour comes from the evaluation
 * code: nothing here is a schematic.
 */
export default function PatchExplainer({ photo, aspect, threshold, bankSize, distances, nearest }: Props) {
  const { t, number } = useI18n()
  const [step, setStep] = useState(0)
  const [turn, setTurn] = useState(0)
  const still = useReducedMotion()
  const root = useRef<HTMLDivElement>(null)
  const visible = useInView(root)

  const height = WIDTH / aspect
  const patchW = WIDTH / GRID
  const patchH = height / GRID
  const memoryTop = height + 70
  const memoryHeight = Math.ceil(bankSize / COLUMNS) * CELL

  // The most unusual patch first, then a regular sample of the others.
  const visits = useMemo(() => {
    const most = distances.reduce((best, value, i) => (value > distances[best]! ? i : best), 0)
    return [most, ...Array.from({ length: 12 }, (_, i) => (most + (i + 1) * 211) % distances.length)]
  }, [distances])
  useEffect(() => {
    if (step !== 1 || still || !visible) return
    const timer = setInterval(() => setTurn((n) => n + 1), 1400)
    return () => clearInterval(timer)
  }, [step, still, visible])

  const patch = visits[turn % visits.length]!
  const distance = distances[patch]!
  const suspect = distance > threshold
  const memory = nearest[patch]!
  const from = { x: ((patch % GRID) + 0.5) * patchW, y: (Math.floor(patch / GRID) + 0.5) * patchH }
  const to = { x: ((memory % COLUMNS) + 0.5) * CELL, y: memoryTop + (Math.floor(memory / COLUMNS) + 0.5) * CELL }

  const lines = useMemo(() => {
    let d = ''
    for (let i = 0; i <= GRID; i++) d += `M${i * patchW} 0V${height}M0 ${i * patchH}H${WIDTH}`
    return d
  }, [height, patchW, patchH])
  const used = useMemo(() => [...new Set(nearest)].map((i) => `M${(i % COLUMNS) * CELL} ${memoryTop + Math.floor(i / COLUMNS) * CELL}h${CELL - 1}v${CELL - 1}h${1 - CELL}z`).join(''), [nearest, memoryTop])
  const cells = useMemo(
    () => Array.from(distances, (d, i) => <rect key={i} x={(i % GRID) * patchW} y={Math.floor(i / GRID) * patchH} width={patchW + 0.5} height={patchH + 0.5} fill={`rgb(${inferno(relativeHeat(d, threshold)).map(Math.round).join(' ')})`} />),
    [distances, threshold, patchW, patchH],
  )
  const spring = { type: 'spring', stiffness: 170, damping: 24 } as const
  const show = (on: boolean) => ({ opacity: on ? 1 : 0, transition: 'opacity 250ms' })

  return (
    <div ref={root} className="grid gap-x-12 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <div className="sticky top-0 z-10 self-start bg-bench py-3 lg:top-8">
        <div className="table-surface p-3 sm:p-5">
          <svg viewBox={`0 0 ${WIDTH} ${memoryTop + memoryHeight}`} role="img" aria-label={t.home.howSteps[step]![1]} className="block max-h-[52vh] w-full lg:max-h-[80vh]">
            <image href={photo} width={WIDTH} height={height} preserveAspectRatio="none" />
            <g style={{ ...show(step === 2), opacity: step === 2 ? 0.8 : 0 }}>{cells}</g>
            <path d={lines} stroke="#fff" strokeWidth="1.2" fill="none" style={{ ...show(true), opacity: step === 0 ? 0.75 : 0.25 }} />

            <text x="0" y={memoryTop - 16} fill="#101b35" className="text-[42px] sm:text-[25px]">{t.home.memory(number(bankSize, 0))}</text>
            <pattern id="memory" width={CELL} height={CELL} y={memoryTop} patternUnits="userSpaceOnUse"><rect width={CELL - 1} height={CELL - 1} fill="#c3ced9" /></pattern>
            <rect y={memoryTop} width={WIDTH} height={memoryHeight} fill="url(#memory)" />
            <path d={used} fill="#3f5a8a" style={show(step > 0)} />

            <g style={show(step === 1)}>
              <motion.line initial={false} animate={{ x1: from.x, y1: from.y, x2: to.x, y2: to.y }} transition={spring} stroke="#101b35" strokeWidth="6" />
              <motion.line initial={false} animate={{ x1: from.x, y1: from.y, x2: to.x, y2: to.y }} transition={spring} stroke={suspect ? '#ff5a00' : '#fff'} strokeWidth="3" />
              <motion.rect initial={false} animate={{ x: from.x - patchW / 2, y: from.y - patchH / 2 }} transition={spring} width={patchW} height={patchH} fill="none" stroke={suspect ? '#ff5a00' : '#fff'} strokeWidth="5" />
              <motion.rect initial={false} animate={{ x: to.x - 9, y: to.y - 9 }} transition={spring} width="18" height="18" fill={suspect ? '#ff5a00' : '#fff'} stroke="#101b35" strokeWidth="3" />
            </g>
          </svg>
          <p className="num mt-2 min-h-6 text-center text-sm" style={show(step === 1)} aria-hidden={step !== 1}>{t.home.howPatch(number(distance), suspect)}</p>
        </div>
      </div>
      <ol>
        {t.home.howSteps.map(([title, text], index) => (
          <Step key={index} active={step === index} onActive={() => setStep(index)} title={title!} text={text!} />
        ))}
      </ol>
    </div>
  )
}

function Step({ title, text, active, onActive }: { title: string; text: string; active: boolean; onActive: () => void }) {
  return (
    <motion.li onViewportEnter={onActive} viewport={{ margin: '-70% 0px -29% 0px' }} className="flex min-h-[45vh] flex-col py-6 last:mb-[15vh] lg:min-h-[85vh] lg:justify-center lg:last:mb-0" style={{ opacity: active ? 1 : 0.72, transition: 'opacity 200ms' }}>
      <h3 className="text-2xl sm:text-3xl">{title}</h3>
      <p className="mt-4 text-lg">{text}</p>
    </motion.li>
  )
}
