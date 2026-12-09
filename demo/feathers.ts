import { styles, svg, type ConfettiConfig } from '../src'

// Brand assets live in demo/private (gitignored), so the public repo never
// ships them. Without them the brand style simply doesn't appear.
const privateSvgs = import.meta.glob<string>('./private/*.svg', { query: '?raw', import: 'default', eager: true })
const brandFeather = Object.entries(privateSvgs).find(([file]) => /feather/i.test(file))?.[1]

const BRAND = ['#8383D2', '#3A3AA1', '#40B84C', '#137547']

const brandShape = brandFeather ? svg(brandFeather, { motion: 'feather' }) : undefined

/** SafetyWing feather in the same bright palette as the paper confetti. */
export const brandStyle: ConfettiConfig | undefined = brandShape && { ...styles.feathers, shapes: [brandShape] }

/** SafetyWing feather in brand colours. */
export const brandColorsStyle: ConfettiConfig | undefined = brandShape && {
  ...styles.feathers,
  shapes: [brandShape],
  colors: [...BRAND, { gradient: ['#8383D2', '#3A3AA1'] }, { gradient: ['#40B84C', '#137547'], angle: 20 }],
}
