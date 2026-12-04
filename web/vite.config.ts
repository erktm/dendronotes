/// <reference types="vitest/config" />
import { build, defineConfig, type Plugin } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// go:embed needs at least one file in dist/. Vite empties dist/ on every
// build, so we recreate the placeholder afterwards.
const keepFile: Plugin = {
  name: 'dendronotes-keep-dist',
  apply: 'build',
  closeBundle() {
    writeFileSync(new URL('./dist/.keep', import.meta.url), '')
  },
}

// The service worker (src/sw.ts) is built on its own into dist/sw.js once the
// app is built: one classic script, with the list of the build's files to
// keep for offline use. A new build gives a new list, so browsers install the
// new worker.
let shellFiles: string[] = []
const serviceWorker: Plugin = {
  name: 'dendronotes-service-worker',
  apply: 'build',
  generateBundle(_, bundle) {
    shellFiles = Object.keys(bundle)
      .filter((f) => f.startsWith('assets/'))
      .sort()
  },
  async closeBundle() {
    const hash = createHash('sha256').update(shellFiles.join('\n')).digest('hex').slice(0, 16)
    await build({
      configFile: false,
      root: fileURLToPath(new URL('.', import.meta.url)),
      logLevel: 'warn',
      define: { __SHELL__: JSON.stringify(shellFiles), __BUILD__: JSON.stringify(hash) },
      build: {
        outDir: 'dist',
        emptyOutDir: false,
        copyPublicDir: false,
        sourcemap: false,
        lib: { entry: 'src/sw.ts', formats: ['iife'], name: 'dendronotesWorker', fileName: () => 'sw.js' },
      },
    })
  },
}

const api = 'http://127.0.0.1:8080'

export default defineConfig({
  plugins: [svelte(), keepFile, serviceWorker],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // No data: URIs for fonts/images: the CSP only allows fonts from 'self'.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    // CodeMirror dominates the main chunk (~300 kB gzipped); Vim is split off.
    chunkSizeWarningLimit: 1024,
    sourcemap: false,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // palettes.test.ts reads the design tokens as text (tokens.css?raw).
    css: { include: [/tokens\.css/, /drawing\.css/] },
  },
  server: {
    port: 5173,
    strictPort: true,
    // In dev mode Vite serves the frontend and the Go server the API.
    proxy: {
      '/api': api,
      '/healthz': api,
      '/readyz': api,
    },
  },
})
