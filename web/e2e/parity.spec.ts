import type {} from '../src/inference/parity'
import { expect, test } from '@playwright/test'

/**
 * Largest accepted gap between a distance computed by PyTorch and by the browser, on any patch.
 * Scores are around 1 to 3. The measured gap is about 2e-6 in Chromium.
 */
const TOLERANCE = 1e-3

test('the browser gives the same scores as Python', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/parity.html?engine=wasm')
  const report = await page.evaluate(() => window.parity)
  expect(report.photos.length).toBeGreaterThan(0)
  for (const photo of report.photos) {
    expect.soft(Math.abs(photo.browser - photo.python), photo.file).toBeLessThan(TOLERANCE)
    expect.soft(photo.patchGap, photo.file).toBeLessThan(TOLERANCE)
    expect.soft(photo.sameVerdict, photo.file).toBe(true)
  }
})
