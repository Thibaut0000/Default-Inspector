// Writes light WebP copies of the example photos for display. The model always reads the original JPEG.
import { globSync, statSync } from 'node:fs'
import sharp from 'sharp'

const WIDTHS = [480, 720, 960]
const root = new URL('../public/', import.meta.url).pathname
const age = (file) => statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0

for (const photo of globSync('samples/**/*.jpg', { cwd: root }))
  for (const width of WIDTHS) {
    const output = `${root}${photo.replace(/\.jpg$/, `.${width}.webp`)}`
    if (age(output) < age(root + photo)) await sharp(root + photo).resize({ width }).webp({ quality: 58 }).toFile(output)
  }
