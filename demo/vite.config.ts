import { readdirSync, renameSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))

// Sounds the celebrate page uses; the rest of public/sfx is left out of its build.
const CELEBRATE_SFX = ['sfx/cork.mp3', 'sfx/chickens/hen-call-1.mp3', 'sfx/chickens/hen-call-2.mp3', 'sfx/chickens/hen-call-3.mp3']

/** Shareable folder: celebrate.html → index.html, only the sounds it needs. */
const celebrateFolder = (outDir: string): Plugin => ({
  name: 'celebrate-folder',
  apply: 'build',
  closeBundle() {
    renameSync(`${outDir}/celebrate.html`, `${outDir}/index.html`)
    const walk = (dir: string): string[] =>
      readdirSync(`${outDir}/${dir}`, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]))
    for (const f of walk('sfx')) if (!CELEBRATE_SFX.includes(f)) rmSync(`${outDir}/${f}`)
  },
})

export default defineConfig(({ mode }) => {
  // `pnpm build:celebrate` → demo/dist-celebrate: just the share page, relative paths.
  if (mode === 'celebrate') {
    const outDir = here('./dist-celebrate')
    return {
      plugins: [react(), celebrateFolder(outDir)],
      base: './',
      build: { outDir, emptyOutDir: true, rollupOptions: { input: here('./celebrate.html') } },
    }
  }
  return {
    plugins: [react()],
    server: { host: true },
    base: './',
    build: { rollupOptions: { input: { main: here('./index.html'), celebrate: here('./celebrate.html') } } },
  }
})
