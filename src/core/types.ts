/** A solid CSS colour, or a linear gradient across the piece. */
export type Paint = string | { gradient: string[]; angle?: number }

/**
 * One colour variant of a shape. Most shapes have a single layer, so a single
 * Paint is enough. Multi-layer shapes (e.g. `path([d1, d2])`) take an array
 * with one Paint per layer.
 */
export type ColorSpec = Paint | Paint[]

/**
 * How a piece moves.
 * - `tumble`: spins and flips like paper confetti (cheap)
 * - `feather`: falling-leaf aerodynamics in the screen plane: rides the cannon's
 *   air blast, then rocks down in swings it banks into
 */
export type Motion = 'tumble' | 'feather'

/** Physics for `motion: 'feather'` pieces (falling-leaf model in the screen plane). */
export interface FeatherConfig {
  /** Fall speed lying flat, viewport-heights/s (swinging feathers fall a bit slower). Default 0.15. */
  fall?: number
  /** Drag through the feather ÷ drag along it. Higher = longer glides. Default 3. */
  glide?: number
  /** Swing size: aerodynamic length × the drawn feather. Wider, slower swings. Default 3.5. */
  swing?: number
  /** Lift: how much each swing swoops up at its end. Default 1. */
  lift?: number
  /** Rotational damping: higher = softer, rounder rocking. Default 1. */
  soften?: number
  /** Vane curvature: rights the feather like a shallow bowl, keeps it rocking instead of diving. Default 0.2. */
  curl?: number
  /** Heavier feathers carry more momentum, swoop further and can tumble. Default 1. */
  weight?: number
  /** How much the vane turns around the shaft (visual only), 0–1. Default 0.5. */
  roll?: number
  /** Random air movement, viewport-heights/s. Default 0.04. */
  air?: number
  /** How long the cannon's air blast carries feathers, seconds. Default 0.2. */
  jet?: number
}

/** Sound on fire: your own samples and loudness. */
export interface SoundConfig {
  /** 0–1. Default 0.5. */
  volume?: number
  /** Sample URL(s); one is picked at random per fire. Default: the built-in champagne cork. */
  src?: string | string[]
}

export interface Cannon {
  /** 0–1 across the anchor box (the viewport unless an anchor element is given). */
  x: number
  /** 0–1 down the anchor box. */
  y: number
  /** Degrees. 0 = straight up, positive = clockwise (to the right). */
  angle: number
  /** Width of the firing cone in degrees. */
  spread: number
  /** Launch speed of the fastest pieces, in viewport-heights per second. */
  power: number
  /**
   * Launch speed of the slowest pieces (same units). Each piece gets a random
   * speed between `minPower` and `power`. Default: `power × (1 − powerVariance)`.
   */
  minPower?: number
  /**
   * Hide this cannon's pieces wherever they're inside a shape on the anchor,
   * e.g. the inside of a party popper, so they appear from its mouth. Cut
   * precisely along the shape's edge, and redrawn on the anchor's current box
   * every frame. Ignored when the anchor is the viewport, or once it's gone.
   */
  clip?: CannonClip
}

/** A shape on the anchor, in its own coordinates (see `Cannon.clip`). */
export interface CannonClip {
  /** SVG path data (the `d` attribute), in `viewBox` units. */
  path: string
  /**
   * The path's coordinate box, stretched onto the anchor's box (like
   * `preserveAspectRatio="none"`): `[width, height]`, or `[minX, minY, width,
   * height]` as in an SVG `viewBox`. Use the image's own pixel size to trace
   * over an `<img>`.
   */
  viewBox: [number, number] | [number, number, number, number]
  /** How overlapping parts and holes count as inside. Default `'nonzero'`, as in SVG. */
  fillRule?: 'nonzero' | 'evenodd'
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
  /**
   * How much of each palette colour, in the same order as `colors`: percentages
   * or any relative numbers (`[50, 30, 20]`). Default: even.
   */
  colorWeights?: number[]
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
  /** For cannons without `minPower`: how much launch speed varies (0 = all the same, 1 = 0–100%). */
  powerVariance?: number
  /** Seconds before a piece fades out, even if it is still on screen. */
  lifetime?: number
  /** Seconds before firing. */
  delay?: number
  /** Physics for `motion: 'feather'` shapes. */
  feather?: FeatherConfig
  /** Override every shape's motion (e.g. try feathers with paper physics). */
  motion?: Motion
  /**
   * Draw on a `<ConfettiLayer name="…" />` instead of the top canvas.
   * - `'behind'`: every piece on the layer named "behind"
   * - `{ rise: 'behind', fall: 'front' }`: behind while flying up, in front once
   *   falling ('front' is the default top canvas)
   */
  layer?: string | { rise: string; fall: string }
  /**
   * Attach the cannons to the element matching this CSS selector (`'#signup'`,
   * `'[data-confetti="hero"]'`), or `'viewport'`. Wins over the hook's `anchor`
   * option. Handy when there's no ref to pass, and what the editor's Attach
   * button writes.
   */
  anchor?: string
  /**
   * What to do when the user prefers reduced motion.
   * - `reduce` (default): a quarter of the pieces, no stream
   * - `skip`: nothing
   * - `ignore`: full effect
   */
  reducedMotion?: 'reduce' | 'skip' | 'ignore'
  /**
   * Play a sound on fire (once per fire, not per cannon). Off by default.
   * - `true`: the built-in champagne cork
   * - `'/bawk.mp3'` or `['/a.mp3', '/b.mp3']`: your own sample(s), one picked at random
   * - `{ src, volume }`: same, with a volume (0–1, default 0.5)
   *
   * Only plays when fired from a user interaction (browser autoplay rules).
   */
  sound?: boolean | string | string[] | SoundConfig
}

export type ResolvedConfig = Required<Omit<ConfettiConfig, 'feather' | 'motion' | 'layer' | 'colorWeights' | 'anchor'>> & {
  colorWeights?: number[]
  anchor?: string
  feather: Required<FeatherConfig>
  motion?: Motion
  layer?: ConfettiConfig['layer']
}

/**
 * Something cannons can be positioned relative to: an element, a CSS selector
 * (`'#signup'`, or `'viewport'`), or a function returning an element or a rect.
 * No anchor means the viewport.
 *
 * Once an anchor is gone (element removed or `display: none`, selector matches
 * nothing, function returns nothing), it never falls back to the viewport: a
 * fire does nothing, and a running stream ends while its pieces keep falling.
 */
export type Anchor = Element | string | null | undefined | (() => Element | DOMRect | null | undefined)

export interface FireOptions {
  anchor?: Anchor
  /** Tag this fire so `stop(key)` can end its stream without touching others. */
  key?: unknown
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
  /**
   * Feathers only: where the quill end is, as [x, y] in 0–1 of the shape's box.
   * Default: found automatically as the lowest point of the drawn shape.
   */
  base?: [number, number]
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
  readonly base?: [number, number]
  /** Called once before the first draw (image decoding etc). */
  load?(): Promise<void>
  /** Draw the piece into the box [0, w] × [0, h]. */
  draw(ctx: CanvasRenderingContext2D, w: number, h: number, fills: LayerFill[]): void
}
