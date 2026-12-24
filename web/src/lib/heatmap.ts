/**
 * Inferno (matplotlib), sampled every 1/16 and interpolated linearly.
 * Perceptually uniform: equal steps in distance look like equal steps in lightness.
 */
const INFERNO: readonly (readonly [number, number, number])[] = [
  [0, 0, 4], [11, 7, 36], [32, 12, 74], [59, 9, 100], [87, 16, 110], [113, 25, 110], [138, 34, 106], [164, 44, 96], [188, 55, 84],
  [210, 70, 67], [229, 92, 48], [243, 120, 25], [251, 154, 6], [251, 190, 35], [244, 226, 86], [242, 248, 134], [252, 255, 164],
]

export function inferno(t: number): [number, number, number] {
  const x = Math.min(1, Math.max(0, t)) * (INFERNO.length - 1)
  const i = Math.min(INFERNO.length - 2, Math.floor(x))
  const a = INFERNO[i]!
  const b = INFERNO[i + 1]!
  const f = x - i
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
}

/**
 * Position on the colour scale, relative to the threshold so that two images of the same object compare:
 * 0 at 70% of the threshold, 0.5 at the threshold, 1 at 130%. Healthy patches sit around 75% on VisA.
 */
export function relativeHeat(distance: number, threshold: number): number {
  if (!(threshold > 0)) return 0
  return Math.min(1, Math.max(0, (distance / threshold - 0.7) / 0.6))
}

export function paintHeatmap(canvas: HTMLCanvasElement, map: Float32Array, threshold: number): void {
  const size = Math.round(Math.sqrt(map.length))
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) return
  const image = context.createImageData(size, size)
  for (let i = 0; i < map.length; i++) {
    const [r, g, b] = inferno(relativeHeat(map[i]!, threshold))
    image.data.set([r, g, b, 255], i * 4)
  }
  context.putImageData(image, 0, 0)
}

export const maxOf = (values: Float32Array): number => values.reduce((a, b) => Math.max(a, b), -Infinity)

/**
 * Level at which the suspect area is outlined. The displayed map is blurred, so its peak sits below the
 * score; without the second term a small defect just above the threshold would get no outline.
 */
export function outlineLevel(map: Float32Array, threshold: number): number {
  return Math.min(threshold, maxOf(map) * 0.85)
}

/** Marching squares: outline of `map >= level` as an SVG path in map pixel units. */
export function contourPath(map: Float32Array, level: number): string {
  const size = Math.round(Math.sqrt(map.length))
  // One cell of padding below the level closes shapes that touch the border.
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= size || y >= size ? -Infinity : map[y * size + x]!)
  const cut = (a: number, b: number) => (Number.isFinite(a) && Number.isFinite(b) ? (level - a) / (b - a) : 0.5)
  const next = new Map<string, [string, number, number]>()
  const key = (x: number, y: number, edge: 'h' | 'v') => `${x},${y},${edge}`

  for (let y = -1; y < size; y++)
    for (let x = -1; x < size; x++) {
      const tl = at(x, y)
      const tr = at(x + 1, y)
      const br = at(x + 1, y + 1)
      const bl = at(x, y + 1)
      const code = (tl >= level ? 8 : 0) | (tr >= level ? 4 : 0) | (br >= level ? 2 : 0) | (bl >= level ? 1 : 0)
      if (code === 0 || code === 15) continue
      type Point = [string, number, number]
      const top: Point = [key(x, y, 'h'), x + cut(tl, tr), y]
      const right: Point = [key(x + 1, y, 'v'), x + 1, y + cut(tr, br)]
      const bottom: Point = [key(x, y + 1, 'h'), x + cut(bl, br), y + 1]
      const left: Point = [key(x, y, 'v'), x, y + cut(tl, bl)]
      // Segments run with the inside on their right, so each edge starts exactly one segment.
      const add = (from: Point, to: Point) => next.set(from[0], to)
      switch (code) {
        case 1: add(bottom, left); break
        case 2: add(right, bottom); break
        case 3: add(right, left); break
        case 4: add(top, right); break
        case 5: add(top, left); add(bottom, right); break
        case 6: add(top, bottom); break
        case 7: add(top, left); break
        case 8: add(left, top); break
        case 9: add(bottom, top); break
        case 10: add(left, bottom); add(right, top); break
        case 11: add(right, top); break
        case 12: add(left, right); break
        case 13: add(bottom, right); break
        case 14: add(left, bottom); break
      }
    }

  let path = ''
  while (next.size > 0) {
    const start = next.keys().next().value as string
    let cursor: string | undefined = start
    let first = true
    while (cursor !== undefined) {
      const point = next.get(cursor)
      if (!point) break
      next.delete(cursor)
      path += `${first ? 'M' : 'L'}${(point[1] + 0.5).toFixed(1)} ${(point[2] + 0.5).toFixed(1)}`
      first = false
      cursor = point[0]
    }
    path += 'Z'
  }
  return path
}
