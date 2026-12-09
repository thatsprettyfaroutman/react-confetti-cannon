import { path, svg, type Shape, type ShapeOptions } from '../src'

// Brand assets live in demo/private (gitignored). Without them the demo
// falls back to a generic feather drawn here.
const privateSvgs = import.meta.glob<string>('./private/*.svg', { query: '?raw', import: 'default', eager: true })
const brandFeather = Object.entries(privateSvgs).find(([file]) => /feather/i.test(file))?.[1]

const GENERIC_FEATHER = [
  // vane
  'M12 1C18.5 6 21 15 19 24c-1.6 7-5 12-6.6 15.5L12 40l-.4-.5C10 36 6.6 31 5 24 3 15 5.5 6 12 1Z',
  // quill
  'M11.4 8h1.2l.5 38h-2.2Z',
]

export const hasBrandFeather = Boolean(brandFeather)

export const feather = (opts: ShapeOptions = {}): Shape =>
  brandFeather
    ? svg(brandFeather, { motion: 'feather', ...opts })
    : path(GENERIC_FEATHER, { viewBox: [24, 46], motion: 'feather', ...opts })
