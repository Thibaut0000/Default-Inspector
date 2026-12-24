import type { Manifest, ManifestObject } from '../lib/manifest'

/** Drawn placeholder part, so no one mistakes it for a dataset photo. */
function drawing(fill: string, scratch: boolean): string {
  const canvas = document.createElement('canvas')
  canvas.width = 900
  canvas.height = 600
  const c = canvas.getContext('2d')!
  c.fillStyle = '#cfd6dc'
  c.fillRect(0, 0, 900, 600)
  c.fillStyle = fill
  c.fillRect(170, 130, 560, 340)
  c.fillStyle = '#e8edf0'
  for (const [x, y] of [[230, 190], [670, 190], [230, 410], [670, 410]] as const) {
    c.beginPath()
    c.arc(x, y, 20, 0, 7)
    c.fill()
  }
  if (scratch) {
    c.lineWidth = 7
    c.beginPath()
    c.moveTo(380, 260)
    c.lineTo(520, 350)
    c.stroke()
  }
  c.fillStyle = '#101b35'
  c.font = '28px sans-serif'
  c.textAlign = 'center'
  c.fillText('PLACEHOLDER', 450, 560)
  return canvas.toDataURL('image/jpeg')
}

const object = (id: string, en: string, fr: string, fill: string): ManifestObject => ({
  id,
  name: { en, fr },
  bank: '',
  bankBytes: 0,
  patches: 8,
  dim: 384,
  threshold: 2.4,
  samples: [false, true].map((scratch) => ({
    file: drawing(fill, scratch),
    label: scratch ? 'anomaly' : 'normal',
    score: null,
    map: null,
    mask: null,
    nearest: null,
  })),
})

export const fakeManifest: Manifest = {
  objects: [object('fake-a', 'Placeholder A', 'Factice A', '#4f7566'), object('fake-b', 'Placeholder B', 'Factice B', '#6d6a8a')],
}
