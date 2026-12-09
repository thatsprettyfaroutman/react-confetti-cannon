/** A solid CSS colour, or a linear gradient across the piece. */
export type Paint = string | { gradient: string[]; angle?: number }

/**
 * One colour variant of a shape. Most shapes have a single layer, so a single
 * Paint is enough. Multi-layer shapes (e.g. `path([d1, d2])`) take an array
 * with one Paint per layer.
 */
export type ColorSpec = Paint | Paint[]

/**
 * How a piece moves once it has slowed down.
 * - `tumble`: spins and flips like paper confetti
 * - `glide`: settles into a side-to-side rocking fall, like a feather or leaf
 */
export type Motion = 'tumble' | 'glide'

export interface Cannon {
  /** 0–1 across the anchor box (the viewport unless an anchor element is given). */
  x: number
  /** 0–1 down the anchor box. */
  y: number
  /** Degrees. 0 = straight up, positive = clockwise (to the right). */
  angle: number
  /** Width of the firing cone in degrees. */
  spread: number
  /** Launch speed in viewport-heights per second. */
  power: number
}

export interface ConfettiConfig {
  cannons?: Cannon[]
  /** Pieces fired from each cannon at once. */
  burst?: number
  /** Extra pieces per cannon, spread over `streamDuration`. */
  stream?: number
  /** Seconds. */
  streamDuration?: number
  shapes?: Shape[]
  /** Global palette. Shapes may override with their own `colors`. */
  colors?: ColorSpec[]
  /** Size range in CSS px (longest side of the piece). */
  size?: [number, number]
  /** Viewport-heights per second². */
  gravity?: number
  /** Air drag, 1/s. Higher = pops and floats, lower = flies further. */
  drag?: number
  /** Side-to-side sway while falling. 0 = none, 1 = default. */
  flutter?: number
  /** Spin / flip speed multiplier. */
  spin?: number
  /** How much launch speed varies piece to piece (0 = all the same, 1 = 0–100%). */
  powerVariance?: number
  /** Seconds before a piece fades out, even if it is still on screen. */
  lifetime?: number
  /** Seconds before firing. */
  delay?: number
  /**
   * What to do when the user prefers reduced motion.
   * - `reduce` (default): a quarter of the pieces, no stream
   * - `skip`: nothing
   * - `ignore`: full effect
   */
  reducedMotion?: 'reduce' | 'skip' | 'ignore'
}

export type ResolvedConfig = Required<ConfettiConfig>

/** Something cannons can be positioned relative to. */
export type Anchor = Element | null | undefined | (() => Element | DOMRect | null | undefined)

export interface FireOptions {
  anchor?: Anchor
}

export interface ShapeOptions {
  /** Relative spawn probability. Default 1. */
  weight?: number
  /** Overrides the global palette for this shape. */
  colors?: ColorSpec[]
  /** Size multiplier. Default 1. */
  scale?: number
  /** Default `tumble`. */
  motion?: Motion
}

/** Fill style passed to a shape's draw function, one per layer. */
export type LayerFill = string | CanvasGradient

export interface Shape {
  /** Unique id, used for sprite caching. */
  readonly id: string
  /** width / height of the piece. */
  readonly aspect: number
  /** Number of paint slots. */
  readonly layers: number
  /** False for full-colour images that ignore the palette. */
  readonly tintable: boolean
  readonly weight: number
  readonly scale: number
  readonly motion: Motion
  readonly colors?: ColorSpec[]
  /** Called once before the first draw (image decoding etc). */
  load?(): Promise<void>
  /** Draw the piece into the box [0, w] × [0, h]. */
  draw(ctx: CanvasRenderingContext2D, w: number, h: number, fills: LayerFill[]): void
}
