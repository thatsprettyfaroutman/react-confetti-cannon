import { styles, svg, type ConfettiConfig } from '../src'

// Brand assets live in demo/private (gitignored), so the public repo never
// ships them. Without them the brand style simply doesn't appear.
const privateSvgs = import.meta.glob<string>('./private/*.svg', { query: '?raw', import: 'default', eager: true })
const brandFeather = Object.entries(privateSvgs).find(([file]) => /feather/i.test(file))?.[1]

const BRAND = ['#8383D2', '#3A3AA1', '#40B84C', '#137547']

export const brandStyle: ConfettiConfig | undefined = brandFeather ? {
  ...styles.feathers,
  shapes: [svg(brandFeather, { motion: 'feather' })],
  colors: [...BRAND, { gradient: ['#8383D2', '#3A3AA1'] }, { gradient: ['#40B84C', '#137547'], angle: 20 }],
} : undefined
