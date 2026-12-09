import { defineConfig } from 'tsup'

export default defineConfig({
  entry: { index: 'src/index.ts', editor: 'src/editor/index.ts' },
  format: ['esm'],
  dts: true,
  clean: true,
  minify: false,
  sourcemap: true,
  target: 'es2020',
  external: ['react', 'react-dom', 'react/jsx-runtime'],
  // Next.js App Router: everything here touches the DOM, so mark both entries as client modules.
  banner: { js: "'use client';" },
})
