import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import sharp from 'sharp'
import { SITE_NAME } from './src/config'
import { displaySet, HERO_SIZES, heroSample } from './src/lib/hero'
import type { Manifest } from './src/lib/manifest'

// Cross-origin isolation lets ONNX Runtime use WASM threads. vercel.json sends the same headers.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

// Link previews need absolute addresses. Vercel gives the production domain at build time.
const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL
const hero = heroSample(JSON.parse(readFileSync(new URL('public/models/manifest.json', import.meta.url), 'utf8')) as Manifest)
const photo = hero && (await sharp(new URL(`public/${hero.sample.file}`, import.meta.url).pathname).metadata())

const siteTags: Plugin = {
  name: 'site-tags',
  transformIndexHtml(html, { bundle }) {
    const page = html.replaceAll('%SITE_NAME%', SITE_NAME).replaceAll('%SITE_URL%', domain ? `https://${domain}` : '')
    // Every route is served this file, but only the home page shows the opening photo.
    const preload = hero && `if (location.pathname === '/') document.head.append(Object.assign(document.createElement('link'), ${JSON.stringify({ rel: 'preload', as: 'image', fetchPriority: 'high', imageSizes: HERO_SIZES, imageSrcset: displaySet(hero.sample.file) })}))`
    const font = Object.keys(bundle ?? {}).find((file) => /archivo-latin-wdth-normal.*\.woff2$/.test(file))
    return {
      html: page,
      tags: [
        ...(preload ? [{ tag: 'script', children: preload, injectTo: 'head-prepend' as const }] : []),
        ...(font ? [{ tag: 'link', attrs: { rel: 'preload', href: `/${font}`, as: 'font', type: 'font/woff2', crossorigin: true }, injectTo: 'head-prepend' as const }] : []),
      ],
    }
  },
}

export default defineConfig({
  plugins: [react(), tailwindcss(), siteTags],
  define: { __HERO_ASPECT__: photo ? photo.width / photo.height : 4 / 3 },
  worker: { format: 'es' },
  // parity.html recomputes the published scores in the visitor's browser; the end-to-end test reads it.
  build: { rolldownOptions: { input: ['index.html', 'parity.html'] } },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  server: { headers: isolation },
  preview: { headers: isolation },
  test: { include: ['src/**/*.test.ts'] },
})
