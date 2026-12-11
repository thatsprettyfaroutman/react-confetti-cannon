import { defaultShapes } from './shapes'
import type { ConfettiConfig, FeatherConfig, ResolvedConfig } from './types'

const stripUndefined = <T extends object>(o: T): Partial<T> =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>

export const DEFAULT_COLORS = ['#25DEB3', '#00A8FF', '#EE295C', '#FFD43B', '#66BEEC', '#9B6DFF']

let shapes: ResolvedConfig['shapes'] | undefined

export const defaults = (): ResolvedConfig => ({
  cannons: [{ x: 0.5, y: 1, angle: 0, spread: 50, power: 4 }],
  burst: 90,
  stream: 0,
  streamDuration: 1,
  shapes: (shapes ??= defaultShapes()),
  colors: DEFAULT_COLORS,
  size: [8, 16],
  gravity: 1,
  drag: 4,
  flutter: 1,
  spin: 1,
  powerVariance: 0.5,
  lifetime: 10,
  delay: 0,
  reducedMotion: 'reduce',
  sound: false,
  feather: { ...FEATHER_DEFAULTS },
})

export const FEATHER_DEFAULTS: Required<FeatherConfig> = {
  fall: 0.15,
  glide: 3,
  swing: 3.5,
  lift: 1,
  soften: 1,
  curl: 0.2,
  weight: 1,
  roll: 0.5,
  air: 0.04,
  jet: 0.2,
}

export const resolveConfig = (...layers: (ConfettiConfig | undefined)[]): ResolvedConfig => {
  const out = defaults()
  for (const layer of layers) {
    if (!layer) continue
    for (const k in layer) {
      const v = layer[k as keyof ConfettiConfig]
      if (v === undefined) continue
      if (k === 'feather') out.feather = { ...out.feather, ...stripUndefined(v as FeatherConfig) }
      else (out as Record<string, unknown>)[k] = v
    }
  }
  return out
}
