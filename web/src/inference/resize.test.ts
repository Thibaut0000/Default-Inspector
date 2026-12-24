import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import fixtures from './fixtures.json'
import { resizeToRgb } from './resize'

/** The same synthetic photo as in ml/tests/test_browser_fixtures.py. */
function pattern(width: number, height: number): Uint8Array {
  const rgba = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      rgba[i] = (x * 7 + y * 13) % 256
      rgba[i + 1] = (x * y) % 256
      rgba[i + 2] = (x * x + 3 * y) % 256
      rgba[i + 3] = 255
    }
  }
  return rgba
}

describe('resizeToRgb', () => {
  it.each(fixtures.resize)('matches Pillow byte for byte from $width x $height', (fixture) => {
    const { width, height, sha256 } = fixture
    const rgb = resizeToRgb(pattern(width, height), width, height, 224, 224)
    expect(createHash('sha256').update(rgb).digest('hex')).toBe(sha256)
  })
})
