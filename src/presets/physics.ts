import { FEATHER_DEFAULTS } from '../core/defaults'
import type { ConfettiConfig, FeatherConfig, Motion } from '../core/types'

export interface PhysicsPreset extends ConfettiConfig {
  motion: Motion
  gravity: number
  drag: number
  flutter: number
  spin: number
  feather: Required<FeatherConfig>
}

const paperBase = { gravity: 1, drag: 4, flutter: 1, spin: 1, feather: FEATHER_DEFAULTS }

/**
 * Complete physics settings. Spread one over a style to try it:
 * `{ ...styles.feathers, ...physics.paper, cannons }`. The preset's `motion`
 * overrides the shapes' own motion.
 */
export const physics = {
  /** Classic paper confetti: pops, then flutters down. */
  paper: { motion: 'tumble', ...paperBase },
  /** Light paper: lower arc, slow drift, lots of sway. */
  floaty: { motion: 'tumble', ...paperBase, gravity: 0.6, drag: 5.5, flutter: 1.8, spin: 0.6 },
  /** Heavy paper: fast spin, falls quickly. */
  snappy: { motion: 'tumble', ...paperBase, gravity: 2, drag: 3.2, flutter: 0.4, spin: 1.8 },
  /** Falling-leaf aerodynamics: rides the blast, then rocks down. */
  feather: { motion: 'feather', ...paperBase },
  /** Calm, narrow rocking. */
  featherGentle: { motion: 'feather', ...paperBase, feather: { ...FEATHER_DEFAULTS, swing: 2.5, soften: 2, fall: 0.12 } },
  /** Wide swoops, more air. */
  featherWild: { motion: 'feather', ...paperBase, feather: { ...FEATHER_DEFAULTS, swing: 5, lift: 1.5, weight: 1.6, air: 0.08 } },
} satisfies Record<string, PhysicsPreset>

export type PhysicsName = keyof typeof physics

export const PHYSICS_LABELS: Record<PhysicsName, string> = {
  paper: 'Paper',
  floaty: 'Paper · floaty',
  snappy: 'Paper · snappy',
  feather: 'Feather',
  featherGentle: 'Feather · gentle',
  featherWild: 'Feather · wild',
}
