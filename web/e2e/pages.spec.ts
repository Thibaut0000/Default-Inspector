import { readFileSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { defect, failOnPageErrors, fileInput, healthy, metrics, object, photo, verdict } from './helpers'

test('the home page opens without the model, isolated, with the production headers', async ({ page, context }) => {
  const heavy: string[] = []
  context.on('request', (r) => /\.(onnx|wasm)|banks\//.test(r.url()) && heavy.push(r.url()))
  const response = await page.goto('/')
  await expect(page.getByRole('slider', { name: /Slide between/ })).toBeAttached()
  await page.waitForLoadState('networkidle')
  expect(heavy).toEqual([])
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true)
  const { headers } = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8')) as { headers: { headers: { key: string; value: string }[] }[] }
  for (const { key, value } of headers[0]!.headers.filter((h) => h.key.startsWith('Cross-Origin'))) expect(response!.headers()[key.toLowerCase()]).toBe(value)
})

test('results come from metrics.json, or say the evaluation is running', async ({ page, context }) => {
  await context.route('**/metrics.json', (route) => route.fulfill({ status: 404 }))
  await page.goto('/')
  await expect(page.getByText('Evaluation in progress')).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(0)
})

test('history survives a reload and opens without the model', async ({ page, context }) => {
  await page.goto('/inspect')
  await fileInput(page).setInputFiles([photo(defect.file, 'bad.jpg'), photo(healthy.file, 'good.jpg')])
  await expect(page.getByRole('button', { name: /(bad|good)\.jpg, (Defect|No defect) found/ })).toHaveCount(2)
  const heavy: string[] = []
  context.on('request', (r) => /\.(onnx|wasm)|banks\//.test(r.url()) && heavy.push(r.url()))
  await page.goto('/history')
  await expect(page.getByText('2 images inspected, 50% with a defect')).toBeVisible()
  await page.getByLabel('Verdict').selectOption('defect')
  await expect(page.locator('main li')).toHaveCount(1)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export as CSV' }).click()
  const csv = readFileSync(await (await download).path(), 'utf8')
  expect(csv).toContain('bad.jpg,defect')
  expect(csv).not.toContain('good.jpg')
  await page.getByRole('link', { name: /Defect found/ }).click()
  await expect(verdict(page)).toHaveText('Defect found')
  await expect(page.getByTestId('outline')).toBeVisible()
  expect(heavy).toEqual([])
  await page.goto('/history')
  await page.getByRole('button', { name: 'Delete all' }).click()
  await page.getByRole('alert').getByRole('button', { name: 'Delete all' }).click()
  await expect(page.getByText('Nothing inspected yet')).toBeVisible()
})

test('teaching: limits, learning, renaming, inspecting', async ({ page }) => {
  test.setTimeout(120_000)
  const noErrors = failOnPageErrors(page)
  await page.goto('/teach')
  const learn = page.getByRole('button', { name: 'Learn this object' })
  await fileInput(page).setInputFiles(object.samples.slice(0, 4).map((s) => photo(s.file)))
  await expect(page.getByText('Add 1 more photo to start.')).toBeVisible()
  await expect(learn).toBeDisabled()
  await fileInput(page).setInputFiles(Array.from({ length: 27 }, (_, i) => photo(healthy.file, `${i}.jpg`)))
  await expect(page.getByText(/30 photos at most/)).toBeVisible()
  await expect(page.getByAltText(/^Photo \d+$/)).toHaveCount(30)
  // 4 different photos and 4 copies: too little to learn from, whatever the count says.
  for (let i = 30; i > 8; i--) await page.getByRole('button', { name: `Remove photo ${i}`, exact: true }).click()
  await page.getByLabel('Object name').fill('Sensor')
  await learn.click()
  await expect(page.getByRole('heading', { name: 'Not learned yet' })).toBeVisible()
  await expect(page.getByText(/Almost the same as another photo/).first()).toBeVisible()
  await expect(page.getByText('Objects you teach will be listed here.')).toBeVisible()
  await page.getByRole('button', { name: 'Change the photos' }).click()
  for (let i = 8; i > 4; i--) await page.getByRole('button', { name: `Remove photo ${i}`, exact: true }).click()
  await fileInput(page).setInputFiles([...object.samples.slice(4, 6), ...metrics.failures!.slice(0, 1)].map((s) => photo(s.file)))
  await learn.click()
  await expect(page.getByRole('heading', { name: '“Sensor” is learned' })).toBeVisible()
  await expect(page.getByText(/comes from only 7 different photos/)).toBeVisible()
  await page.getByRole('button', { name: 'Rename' }).click()
  await page.getByRole('textbox', { name: 'Object name' }).fill('Distance sensor')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByRole('listitem').filter({ hasText: 'Distance sensor' }).getByRole('link', { name: 'Inspect' }).click()
  await fileInput(page).setInputFiles(photo(healthy.file))
  // This photo is in the memory: only rounding keeps its distance from being zero.
  await expect(verdict(page)).toHaveText('No defect found')
  expect(Number(await page.getByTestId('score').textContent())).toBeLessThan(0.05)
  noErrors()
})

test('teaching: copies do not lower the threshold', async ({ page }) => {
  await page.goto('/teach')
  const five = object.samples.slice(0, 5).map((s) => photo(s.file))
  await fileInput(page).setInputFiles([...five, ...five])
  await page.getByLabel('Object name').fill('Sensor')
  await page.getByRole('button', { name: 'Learn this object' }).click()
  await expect(page.getByText(/only 5 different photos/)).toBeVisible()
  const threshold = (await page.getByText(/^Threshold \d/).textContent())!.match(/[\d.]+\d/)![0]
  // Different photos of one object are never this close. Copies alone would give 0.
  expect(Number(threshold)).toBeGreaterThan(1)
})

for (const colorScheme of ['light', 'dark'] as const)
  for (const width of [375, 1440])
    test(`accessible and without sideways scroll, ${colorScheme} ${width}`, async ({ browser }) => {
      test.setTimeout(120_000)
      const context = await browser.newContext({ colorScheme, viewport: { width, height: 900 }, reducedMotion: 'reduce', baseURL: 'http://localhost:4173' })
      const page = await context.newPage()
      await page.goto(`/inspect?object=${object.id}&sample=${object.samples.indexOf(defect)}`)
      await expect(verdict(page)).toBeVisible()
      for (const path of [null, '/', '/teach', '/history', '/nowhere']) {
        if (path) await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 })).toBeAttached()
        await page.waitForLoadState('networkidle')
        const { violations } = await new AxeBuilder({ page }).analyze()
        expect(violations.map((v) => `${path} ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${path}`).toBeLessThanOrEqual(0)
      }
      await context.close()
    })

test('French covers the whole page and is remembered', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'FR, passer en français' }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Trouver le défaut/)
})
