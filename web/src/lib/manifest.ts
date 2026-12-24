import { useEffect, useState } from 'react'
import type { Bank } from '../inference-types'
import { EngineError, FAKE_ENGINE } from './inspector'

export interface Localized {
  en: string
  fr: string
}

export interface Sample {
  file: string
  label: 'normal' | 'anomaly'
  score: number | null
  map: string | null
  mask: string | null
  nearest: string | null
}

export interface ManifestObject {
  id: string
  name: Localized
  bank: string
  bankBytes: number
  patches: number
  dim: number
  threshold: number
  samples: Sample[]
}

export interface Manifest {
  objects: ManifestObject[]
}

export const publicUrl = (path: string) => (path.startsWith('data:') ? path : `/${path.replace(/^\//, '')}`)

let manifest: Promise<Manifest> | null = null

async function fetchManifest(): Promise<Manifest> {
  if (FAKE_ENGINE) return (await import('../dev/fakeManifest')).fakeManifest
  const response = await fetch(publicUrl('models/manifest.json')).catch(() => null)
  // A static host may answer an unknown path with index.html.
  if (!response?.ok || !response.headers.get('content-type')?.includes('json')) throw new EngineError('network')
  return (await response.json()) as Manifest
}

export function loadManifest(): Promise<Manifest> {
  manifest ??= fetchManifest().catch((error: unknown) => {
    manifest = null
    throw error
  })
  return manifest
}

export type ManifestState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; manifest: Manifest }

export function useManifest(): ManifestState {
  const [state, setState] = useState<ManifestState>({ status: 'loading' })
  useEffect(() => {
    let live = true
    loadManifest().then(
      (value) => live && setState({ status: 'ready', manifest: value }),
      () => live && setState({ status: 'error' }),
    )
    return () => {
      live = false
    }
  }, [])
  return state
}

const banks = new Map<string, Promise<Bank>>()

export function loadBank(object: ManifestObject): Promise<Bank> {
  let bank = banks.get(object.id)
  if (!bank) {
    bank = fetchBank(object)
    bank.catch(() => banks.delete(object.id))
    banks.set(object.id, bank)
  }
  return bank
}

async function fetchBank(object: ManifestObject): Promise<Bank> {
  const { patches, dim, threshold } = object
  if (FAKE_ENGINE) return { data: new ArrayBuffer(0), patches, dim, threshold }
  const response = await fetch(publicUrl(object.bank)).catch(() => null)
  const data = response?.ok ? await response.arrayBuffer().catch(() => null) : null
  if (data?.byteLength !== patches * dim * 2) throw new EngineError('network')
  return { data, patches, dim, threshold }
}

export async function loadFloatMap(path: string): Promise<Float32Array> {
  const response = await fetch(publicUrl(path))
  if (!response.ok) throw new EngineError('network')
  return new Float32Array(await response.arrayBuffer())
}

export async function loadIndexMap(path: string): Promise<Uint32Array> {
  return new Uint32Array((await loadFloatMap(path)).buffer)
}
