import { expect, test } from '@playwright/test'
import { defect, fileInput, healthy, object, photo, publicFile, verdict, watchNetwork } from './helpers'

const origin = 'http://localhost:4173'

test('no photo leaves the device: file, paste, camera, teaching', async ({ page, context }) => {
  test.setTimeout(120_000)
  const leaks = await watchNetwork(context, origin)
  await page.goto('/inspect')
  await fileInput(page).setInputFiles(photo(defect.file, 'mine.jpg'))
  await expect(verdict(page)).toBeVisible()

  await page.evaluate((bytes) => {
    const data = new DataTransfer()
    data.items.add(new File([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))], 'pasted.jpg', { type: 'image/jpeg' }))
    window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
  }, publicFile(healthy.file).toString('base64'))
  await expect(page.getByRole('button', { name: /^pasted\.jpg, (No defect|Defect)/ })).toBeVisible()

  await page.getByRole('button', { name: 'Use the camera' }).click()
  await expect(page.getByText(/images per second/)).toBeVisible()
  await page.getByRole('button', { name: 'Keep this image' }).click()

  await page.goto('/teach')
  await fileInput(page).setInputFiles(object.samples.slice(0, 5).map((s) => photo(s.file)))
  await page.getByLabel('Object name').fill('Sensor')
  await page.getByRole('button', { name: 'Learn this object' }).click()
  await expect(page.getByRole('heading', { name: /is learned/ })).toBeVisible()
  expect(leaks).toEqual([])
})

// Without this, the test above could pass because the watcher sees nothing.
test('the watcher does catch every way of sending data', async ({ page, context }) => {
  const leaks = await watchNetwork(context, origin)
  await page.goto('/')
  const attempts: [string, () => unknown][] = [
    ['POST', () => fetch('/upload', { method: 'POST', body: 'photo' }).catch(() => 0)],
    ['PUT', () => { const x = new XMLHttpRequest(); x.open('PUT', '/upload'); x.send('photo') }],
    ['beacon', () => navigator.sendBeacon('/upload', 'photo')],
    ['WebSocket', () => { new WebSocket('ws://localhost:4173/upload') }],
    ['GET', () => fetch(`/upload?photo=${'x'.repeat(600)}`).catch(() => 0)],
    ['POST', () => { new Worker(URL.createObjectURL(new Blob([`fetch('${location.origin}/upload', { method: 'POST', body: 'photo' }).catch(() => 0)`]))) }],
  ]
  for (const [expected, attempt] of attempts) {
    leaks.length = 0
    await page.evaluate(attempt)
    await expect.poll(() => leaks.join('\n'), { message: expected }).toContain(expected)
  }
})
