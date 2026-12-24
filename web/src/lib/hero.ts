import type { Manifest, ManifestObject, Sample } from './manifest'

export const HERO_SIZES = '(min-width: 1024px) 58vw, 92vw'

export const displayCopy = (file: string, width: 480 | 720 | 960) => `/${file.replace(/\.jpg$/, `.${width}.webp`)}`

export const displaySet = (file: string) => ([480, 720, 960] as const).map((width) => `${displayCopy(file, width)} ${width}w`).join(', ')

export const detected = (object: ManifestObject, sample: Sample) => sample.label === 'anomaly' && (sample.score ?? 0) > object.threshold

/** Opening example: the clearest detection of the first object. index.html preloads its photo. */
export function heroSample({ objects: [object] }: Manifest): { object: ManifestObject; sample: Sample; index: number } | undefined {
  if (!object) return
  const [sample] = object.samples.filter((s) => detected(object, s) && s.map && s.nearest).sort((a, b) => b.score! - a.score!)
  return sample && { object, sample, index: object.samples.indexOf(sample) }
}
