import { readFileSync } from 'node:fs'
import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test'
import type { Manifest } from '../src/lib/manifest'
import type { Metrics } from '../src/lib/metrics'

const root = new URL('../public/', import.meta.url)
export const publicFile = (path: string) => readFileSync(new URL(path, root))
export const manifest = JSON.parse(publicFile('models/manifest.json').toString()) as Manifest
export const metrics = JSON.parse(publicFile('metrics.json').toString()) as Metrics
export const object = manifest.objects[0]!
export const defect = object.samples.find((s) => s.label === 'anomaly' && s.score! > object.threshold * 1.1)!
export const healthy = object.samples.find((s) => s.label === 'normal' && s.score! < object.threshold)!
export const photo = (path: string, name = path.split('/').pop()!) => ({ name, mimeType: 'image/jpeg', buffer: publicFile(path) })

export const verdict = (page: Page) => page.getByTestId('verdict')
export const fileInput = (page: Page) => page.locator('input[type=file]').first()

export async function setRange(range: Locator, value: 'min' | 'max') {
  await range.focus()
  await range.press(value === 'min' ? 'Home' : 'End')
}

/** Stops tests from passing on a page that threw. */
export function failOnPageErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  return () => expect(errors).toEqual([])
}

/**
 * Records anything that could carry a photo off the device: a request to another origin, any request with a
 * body or a method other than GET, an unusually long address, a beacon, a WebSocket, a WebRTC connection.
 * Requests are watched on the whole context, which includes those of workers.
 */
export async function watchNetwork(context: BrowserContext, origin: string): Promise<string[]> {
  const leaks: string[] = []
  await context.exposeFunction('__leak', (what: string) => void leaks.push(what))
  await context.addInitScript(() => {
    const report = (what: string) => void (window as unknown as { __leak(w: string): void }).__leak(what)
    const beacon = navigator.sendBeacon.bind(navigator)
    navigator.sendBeacon = (url, data) => {
      report(`beacon ${String(url)}`)
      return beacon(url, data)
    }
    for (const name of ['WebSocket', 'RTCPeerConnection', 'EventSource'] as const) {
      window[name] = new Proxy(window[name], {
        construct(target, args: unknown[]) {
          report(name)
          return Reflect.construct(target, args) as object
        },
      }) as never
    }
  })
  context.on('request', (request) => {
    const url = request.url()
    if (/^(blob|data):/.test(url)) return
    if (new URL(url).origin !== origin || request.method() !== 'GET' || request.postData() !== null || url.length > 500) leaks.push(`${request.method()} ${url.slice(0, 120)}`)
  })
  context.on('page', (page) => page.on('websocket', (socket) => leaks.push(`websocket ${socket.url()}`)))
  return leaks
}
