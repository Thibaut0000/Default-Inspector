import { expect, test } from '@playwright/test'
import { defect, failOnPageErrors, fileInput, healthy, object, photo, publicFile, setRange, verdict } from './helpers'

test('an example gives the score computed by Python', async ({ page }) => {
  const noErrors = failOnPageErrors(page)
  await page.goto(`/inspect?object=${object.id}&sample=${object.samples.indexOf(defect)}`)
  await expect(verdict(page)).toHaveText('Defect found')
  await expect(page.getByTestId('score')).toHaveText(defect.score!.toFixed(2))
  await expect(page.getByTestId('outline')).toBeVisible()
  await expect(page.getByText('WASM', { exact: true })).toBeVisible()
  noErrors()
})

test('a healthy photo shows no orange', async ({ page }) => {
  await page.goto('/inspect')
  await fileInput(page).setInputFiles(photo(healthy.file))
  await expect(verdict(page)).toHaveText('No defect found')
  await expect(page.getByTestId('outline')).toHaveCount(0)
  const orange = await page.evaluate(() => [...document.querySelectorAll('main *')].filter((e) => {
    const s = getComputedStyle(e)
    return [s.color, s.backgroundColor, s.borderTopColor, s.stroke, s.fill].some((c) => c === 'rgb(255, 90, 0)')
  }).length)
  expect(orange).toBe(0)
})

test('moving the threshold changes verdict, outline and history together', async ({ page }) => {
  await page.goto('/inspect')
  await fileInput(page).setInputFiles(photo(defect.file))
  await expect(verdict(page)).toHaveText('Defect found')
  await setRange(page.getByRole('slider', { name: 'Threshold' }), 'max')
  await expect(verdict(page)).toHaveText('No defect found')
  await expect(page.getByTestId('outline')).toHaveCount(0)
  const threshold = await page.getByTestId('threshold').textContent()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save annotated image' }).click()
  expect((await download).suggestedFilename()).toMatch(/\.png$/)
  // Leaving at once must not lose the change.
  await page.getByRole('link', { name: 'History', exact: true }).click()
  await page.getByRole('link', { name: /No defect found/ }).click()
  await expect(page.getByTestId('threshold')).toHaveText(threshold!)
  await page.getByRole('button', { name: 'Reset to the default threshold' }).click()
  await expect(verdict(page)).toHaveText('Defect found')
})

test('a photo given before the objects are loaded is not lost', async ({ page, context }) => {
  await context.route('**/models/manifest.json', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500))
    await route.continue()
  })
  await page.goto('/inspect')
  await fileInput(page).setInputFiles(photo(defect.file))
  await expect(verdict(page)).toHaveText('Defect found')
})

test('several files at once, with the unreadable ones explained', async ({ page }) => {
  await page.goto('/inspect')
  const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(40)])
  await fileInput(page).setInputFiles([
    photo(defect.file, 'one.jpg'),
    { name: 'phone.heic', mimeType: 'image/heic', buffer: heic },
    { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: publicFile(defect.file).subarray(0, 300) },
    { name: 'notes.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('plain text, renamed') },
    photo(healthy.file, 'two.jpg'),
  ])
  await expect(page.getByText(/phone\.heic is a HEIC photo.*Most Compatible/)).toBeVisible()
  await expect(page.getByText(/broken\.jpg could not be opened/)).toBeVisible()
  await expect(page.getByText(/notes\.jpg is not a JPEG/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'one.jpg, Defect found' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'two.jpg, No defect found' })).toBeVisible()
})

test('a photo rotated by EXIF is shown upright', async ({ page }) => {
  const jpeg = publicFile(defect.file)
  // APP1 segment: little-endian TIFF with one tag, Orientation = 6 (rotate 90 degrees clockwise).
  const exif = Buffer.from('ffe1002245786966000049492a00080000000100120103000100000006000000000000000000'.slice(0, 72), 'hex')
  await page.goto('/inspect')
  await fileInput(page).setInputFiles({ name: 'turned.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([jpeg.subarray(0, 2), exif, jpeg.subarray(2)]) })
  await expect(verdict(page)).toBeVisible()
  const size = await page.getByAltText(/turned\.jpg/).evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight, image.clientWidth, image.clientHeight])
  expect(size[0]!).toBeLessThan(size[1]!)
  expect(size[0]! / size[1]!).toBeCloseTo(size[2]! / size[3]!, 1)
})

test('transparent and very large images are accepted', async ({ page }) => {
  await page.goto('/inspect')
  const make = (width: number, height: number) => page.evaluate(async ([w, h]) => {
    const canvas = new OffscreenCanvas(w!, h!)
    const context = canvas.getContext('2d')!
    context.fillStyle = '#357'
    context.fillRect(w! / 4, h! / 4, w! / 2, h! / 2)
    const bytes = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer())
    return Array.from(bytes)
  }, [width, height])
  const files = await Promise.all([make(300, 200), make(7000, 5000)])
  await fileInput(page).setInputFiles(files.map((bytes, i) => ({ name: `made-${i}.png`, mimeType: 'image/png', buffer: Buffer.from(bytes) })))
  await expect(page.getByRole('button', { name: /made-\d\.png, (Defect|No defect) found/ })).toHaveCount(2)
})

test('the camera stops when the page is left', async ({ page }) => {
  await page.addInitScript(() => {
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    const tracks: MediaStreamTrack[] = []
    Object.assign(window, { tracks })
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await original(constraints)
      tracks.push(...stream.getTracks())
      return stream
    }
  })
  const states = () => page.evaluate(() => (window as unknown as { tracks: MediaStreamTrack[] }).tracks.map((t) => t.readyState))
  await page.goto('/inspect')
  await page.getByRole('button', { name: 'Use the camera' }).click()
  await expect(page.getByText(/images per second/)).toBeVisible()
  expect(await states()).toContain('live')
  await page.getByRole('link', { name: 'History', exact: true }).click()
  await expect.poll(states).not.toContain('live')
})

test('a refused camera says what to do', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('refused', 'NotAllowedError'))
  })
  await page.goto('/inspect')
  await page.getByRole('button', { name: 'Use the camera' }).click()
  await expect(page.getByRole('alert').getByText(/Camera access was refused/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
})

test('a full storage is reported and can be freed', async ({ page }) => {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put
    Object.assign(window, { full: true })
    IDBObjectStore.prototype.put = function (...args) {
      if ((window as unknown as { full: boolean }).full) throw new DOMException('full', 'QuotaExceededError')
      return put.apply(this, args)
    }
  })
  await page.goto('/inspect')
  await fileInput(page).setInputFiles(photo(defect.file))
  await expect(verdict(page)).toBeVisible()
  await expect(page.getByText(/Storage is full/)).toBeVisible()
  await page.evaluate(() => Object.assign(window, { full: false }))
  await page.getByRole('button', { name: /Delete the 20 oldest/ }).click()
  await page.getByRole('link', { name: 'History', exact: true }).click()
  await expect(page.getByText('1 image inspected', { exact: false })).toBeVisible()
})

test('a failed model download can be retried', async ({ page, context }) => {
  await context.route('**/models/extractor.onnx', (route) => route.abort(), { times: 1 })
  await page.goto('/inspect')
  await expect(page.getByText(/model could not be downloaded/)).toBeVisible()
  await page.getByRole('button', { name: 'Try again' }).click()
  await fileInput(page).setInputFiles(photo(defect.file))
  await expect(verdict(page)).toHaveText('Defect found')
})
