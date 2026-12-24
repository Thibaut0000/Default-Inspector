import { expect, it } from 'vitest'
import { sniffImage } from './images'

const bytes = (text: string) => Uint8Array.from(text.padEnd(16, '\0'), (c) => c.charCodeAt(0))

it('recognises formats by signature, not by name', () => {
  expect(sniffImage(bytes('\xff\xd8\xff\xe0'))).toBe('ok')
  expect(sniffImage(bytes('\x89PNG\r\n\x1a\n'))).toBe('ok')
  expect(sniffImage(bytes('RIFF\x10\0\0\0WEBPVP8 '))).toBe('ok')
  expect(sniffImage(bytes('RIFF\x10\0\0\0WAVEfmt '))).toBe('format')
  expect(sniffImage(bytes('\0\0\0\x18ftypheic'))).toBe('heic')
  expect(sniffImage(bytes('\0\0\0\x18ftypmif1'))).toBe('heic')
  expect(sniffImage(bytes('GIF89a'))).toBe('format')
  expect(sniffImage(new Uint8Array())).toBe('format')
})
