import { engine } from './core/registry'
import type { EngineOptions } from './core/engine'
import type { ConfettiConfig, FireOptions } from './core/types'

export { useConfetti, type UseConfettiOptions } from './react/useConfetti'
export { ConfettiLayer, type ConfettiLayerProps } from './react/ConfettiLayer'
export { ConfettiDevTools, type ConfettiDevToolsProps } from './react/DevTools'
export { rect, circle, streamer, path, svg, image, emoji } from './core/shapes'
export { DEFAULT_COLORS, FEATHER_DEFAULTS } from './core/defaults'
export { styles, feather, type StyleName } from './presets/styles'
export { physics, PHYSICS_LABELS, type PhysicsName, type PhysicsPreset } from './presets/physics'
export { mergeConfig } from './core/registry'
export type { ConfettiStats, EngineOptions } from './core/engine'
export type * from './core/types'

/** Fire confetti from anywhere (no React needed). Resolves when the last piece is gone. */
export const fire = (config?: ConfettiConfig, options?: FireOptions) => engine().fire(config, options)

/** Bake sprites (and load images) ahead of time. */
export const preload = (config?: ConfettiConfig) => engine().preload(config)

/**
 * Stop launching: streams end (and fires waiting on `delay` are cancelled), while
 * pieces in flight keep falling. Pass a `key` to stop only fires made with `{ key }`.
 */
export const stop = (key?: unknown) => engine().stop(key)

/** Remove all confetti immediately. */
export const clear = () => engine().clear()

/** Live numbers for debugging / perf HUDs. */
export const stats = () => engine().stats()

/** Global settings: `zIndex`, `maxParticles`, `maxDpr`, `volume` (master, 0 = mute). */
export const configure = (options: Partial<EngineOptions>) => {
  Object.assign(engine().options, options)
}

/** Identity helper so configs get type checking when defined outside a component. */
export const defineConfetti = (config: ConfettiConfig) => config
