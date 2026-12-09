import { SHADE_LEVELS, shadeFactor, type FeatherMeta } from './feather'
import type { ColorSpec, LayerFill, Paint, Shape } from './types'

/**
 * Every shape × colour variant is drawn once into a shared atlas canvas, in a
 * few pre-shaded versions:
 * - tumble pieces: front face + a darker back face
 * - feathers: SHADE_LEVELS brightness steps, picked per frame from the 3D lighting
 * Each particle is then a single `drawImage`, and every draw samples the same
 * source image, which keeps the GPU path hot.
 */
export interface Sprite {
  /** Source rect positions of each shade cell, [x0, y0, x1, y1, …] (device px). */
  cells: number[]
  sw: number
  sh: number
  /** Drawn size relative to the particle's size (longest side → 1, plus padding). */
  uw: number
  uh: number
  /** Feathers: shape measurements for the physics (quad coords). */
  meta?: FeatherMeta
}

const PAD = 2 // transparent border so bilinear sampling never bleeds between sprites
const TUMBLE_SHADES = [1, 0.7] // front, back

export class Atlas {
  canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private scratch: HTMLCanvasElement
  private sctx: CanvasRenderingContext2D
  readonly sprites: Sprite[] = []
  private keys = new Map<string, number>()
  private metas = new Map<string, FeatherMeta>()
  private shelfX = 0
  private shelfY = 0
  private shelfH = 0

  constructor() {
    this.canvas = document.createElement('canvas')
    this.canvas.width = 2048
    this.canvas.height = 256
    this.ctx = this.canvas.getContext('2d')!
    this.scratch = document.createElement('canvas')
    this.sctx = this.scratch.getContext('2d', { willReadFrequently: true })!
  }

  /** Sprite index for this shape/colour at roughly `px` device pixels (longest side). */
  get(shape: Shape, color: ColorSpec | null, px: number, motion = shape.motion): number {
    px = Math.min(256, Math.max(16, Math.ceil(px / 8) * 8))
    const key = `${shape.id}|${motion}|${px}|${color == null ? '' : typeof color === 'string' ? color : JSON.stringify(color)}`
    const hit = this.keys.get(key)
    if (hit !== undefined) return hit
    const index = this.bake(shape, color, px, motion === 'feather')
    this.keys.set(key, index)
    return index
  }

  get size() {
    return this.sprites.length
  }

  /** Measured feather shape, if this shape has been baked. */
  metaFor(shapeId: string): FeatherMeta | undefined {
    return this.metas.get(shapeId)
  }

  private bake(shape: Shape, color: ColorSpec | null, px: number, feather: boolean): number {
    const a = shape.aspect
    const bw = Math.max(1, Math.round(a >= 1 ? px : px * a))
    const bh = Math.max(1, Math.round(a >= 1 ? px / a : px))
    const sw = bw + PAD * 2
    const sh = bh + PAD * 2
    const shades = feather ? Array.from({ length: SHADE_LEVELS }, (_, k) => shadeFactor(k)) : TUMBLE_SHADES

    // Draw on a scratch canvas so shapes can use unbounded composite ops freely.
    const s = this.scratch
    if (s.width < sw || s.height < sh) {
      s.width = Math.max(s.width, sw)
      s.height = Math.max(s.height, sh)
    }
    const c = this.sctx
    const draw = () => {
      c.setTransform(1, 0, 0, 1, 0, 0)
      c.globalCompositeOperation = 'source-over'
      c.globalAlpha = 1
      c.clearRect(0, 0, s.width, s.height)
      c.translate(PAD, PAD)
      shape.draw(c, bw, bh, this.fills(c, shape, color, bw, bh))
      c.setTransform(1, 0, 0, 1, 0, 0)
    }

    let meta: FeatherMeta | undefined
    const cells: number[] = []
    const [x0, y0] = this.alloc(sw * shades.length, sh)
    shades.forEach((f, k) => {
      draw()
      if (feather && k === 0) meta = this.measure(shape, sw, sh, bw, bh)
      if (f !== 1) {
        c.globalCompositeOperation = 'source-atop'
        c.fillStyle = f < 1 ? `rgba(0,0,0,${1 - f})` : `rgba(255,255,255,${Math.min(1, f - 1)})`
        c.fillRect(0, 0, sw, sh)
        c.globalCompositeOperation = 'source-over'
      }
      const x = x0 + k * sw
      this.ctx.drawImage(s, 0, 0, sw, sh, x, y0, sw, sh)
      cells.push(x, y0)
    })

    this.sprites.push({ cells, sw, sh, uw: sw / px, uh: sh / px, meta })
    return this.sprites.length - 1
  }

  /**
   * Measure the drawn feather from its pixels: vane centroid (= centre of
   * pressure), spread, quill end and tip. Same for every colour, so cached.
   */
  private measure(shape: Shape, sw: number, sh: number, bw: number, bh: number): FeatherMeta {
    const cached = this.metas.get(shape.id)
    if (cached) return cached
    const toQuad = (x: number, y: number): [number, number] => [x / sw - 0.5, y / sh - 0.5]
    const fallback: FeatherMeta = { cx: 0, cy: 0, suu: 1 / 12, svv: 1 / 12, bx: 0, by: 0.5, tx: 0, ty: -0.5 }
    let px: Uint8ClampedArray
    try {
      px = this.sctx.getImageData(0, 0, sw, sh).data
    } catch {
      // Cross-origin image: can't read pixels, assume a symmetric feather.
      return fallback
    }
    let A = 0
    let sx = 0
    let sy = 0
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const a = px[(y * sw + x) * 4 + 3]
        if (!a) continue
        A += a
        sx += a * (x + 0.5)
        sy += a * (y + 0.5)
      }
    }
    if (!A) return fallback
    const cx = sx / A
    const cy = sy / A
    let suu = 0
    let svv = 0
    // Quill end: given, or the lowest opaque row (centre of its pixels).
    let base: [number, number] | undefined = shape.base ? [PAD + shape.base[0] * bw, PAD + shape.base[1] * bh] : undefined
    for (let y = sh - 1; y >= 0 && !base; y--) {
      let n = 0
      let xs = 0
      for (let x = 0; x < sw; x++) {
        if (px[(y * sw + x) * 4 + 3] > 96) {
          n++
          xs += x + 0.5
        }
      }
      if (n) base = [xs / n, y + 0.5]
    }
    // Tip: the opaque pixel farthest from the quill end.
    let tip: [number, number] = [cx, cy]
    let far = -1
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const a = px[(y * sw + x) * 4 + 3]
        if (!a) continue
        const du = (x + 0.5 - cx) / sw
        const dv = (y + 0.5 - cy) / sh
        suu += a * du * du
        svv += a * dv * dv
        if (a > 96) {
          const d = (x + 0.5 - base![0]) ** 2 + (y + 0.5 - base![1]) ** 2
          if (d > far) {
            far = d
            tip = [x + 0.5, y + 0.5]
          }
        }
      }
    }
    const [qcx, qcy] = toQuad(cx, cy)
    const [bx, by] = toQuad(base![0], base![1])
    const [tx, ty] = toQuad(tip[0], tip[1])
    const meta = { cx: qcx, cy: qcy, suu: suu / A, svv: svv / A, bx, by, tx, ty }
    this.metas.set(shape.id, meta)
    return meta
  }

  private fills(c: CanvasRenderingContext2D, shape: Shape, color: ColorSpec | null, w: number, h: number): LayerFill[] {
    const paints: Paint[] = color == null ? ['#000'] : Array.isArray(color) ? color : [color]
    const out: LayerFill[] = []
    for (let i = 0; i < shape.layers; i++) {
      out.push(toFill(c, paints[Math.min(i, paints.length - 1)], w, h))
    }
    return out
  }

  /** Shelf packer. Grows the atlas downward when full. */
  private alloc(w: number, h: number): [number, number] {
    if (this.shelfX + w > this.canvas.width) {
      this.shelfY += this.shelfH
      this.shelfX = 0
      this.shelfH = 0
    }
    if (this.shelfY + h > this.canvas.height) this.grow(this.shelfY + h)
    const pos: [number, number] = [this.shelfX, this.shelfY]
    this.shelfX += w
    this.shelfH = Math.max(this.shelfH, h)
    return pos
  }

  private grow(minHeight: number) {
    let height = this.canvas.height
    while (height < minHeight) height *= 2
    const next = document.createElement('canvas')
    next.width = this.canvas.width
    next.height = height
    const ctx = next.getContext('2d')!
    ctx.drawImage(this.canvas, 0, 0)
    this.canvas = next
    this.ctx = ctx
  }
}

function toFill(c: CanvasRenderingContext2D, paint: Paint, w: number, h: number): LayerFill {
  if (typeof paint === 'string') return paint
  const stops = paint.gradient
  if (stops.length === 1) return stops[0]
  // 0° = top → bottom, 90° = left → right.
  const t = ((paint.angle ?? 0) * Math.PI) / 180
  const dx = Math.sin(t)
  const dy = Math.cos(t)
  const half = Math.abs((w / 2) * dx) + Math.abs((h / 2) * dy)
  const g = c.createLinearGradient(w / 2 - dx * half, h / 2 - dy * half, w / 2 + dx * half, h / 2 + dy * half)
  stops.forEach((stop, i) => g.addColorStop(i / (stops.length - 1), stop))
  return g
}
