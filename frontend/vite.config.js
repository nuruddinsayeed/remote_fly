import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { website } from './website.js'

// The single source of the version is ../VERSION (see scripts/release.sh).
const version = readFileSync(new URL('../VERSION', import.meta.url), 'utf8').trim()

// The backend (FastAPI) runs on :8000; in development Vite forwards to it.
const backend = process.env.BACKEND_URL || 'http://localhost:8000'

// There are two versions of the app, built from the same source:
//
//   vite build               with Auto-Flight; it needs the backend   -> dist
//   vite build --mode web    without; everything is in the browser    -> dist-web
//
// In the second one a file X.web.js or X.web.jsx, where there is one, takes
// the place of X.js or X.jsx, and __AUTOFLIGHT__ is false. The first one never
// sees either: what is written for the second cannot change it.
export default defineConfig(({ mode }) => {
  const web = mode === 'web'
  return {
    plugins: [react(), web && website()],
    define: { __APP_VERSION__: JSON.stringify(version), __AUTOFLIGHT__: JSON.stringify(!web) },
    ...(web && {
      base: './',                 // it works in a folder of a website as well as at its root
      publicDir: 'public-web',
      resolve: { extensions: ['.web.jsx', '.web.js', '.mjs', '.js', '.jsx', '.json'] },
      build: { outDir: 'dist-web', chunkSizeWarningLimit: 1000 },
    }),
    server: {
      port: 5173,
      ...(web && { fs: { allow: ['.', '../radio'] } }),       // the helper is part of the page
      ...(!web && {
        proxy: {
          '/api': { target: backend, changeOrigin: true },
          '/ws': { target: backend.replace(/^http/, 'ws'), ws: true },
        },
      }),
    },
  }
})
