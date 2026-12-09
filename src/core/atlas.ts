import type { ColorSpec, LayerFill, Paint, Shape } from './types'

/**
 * Every shape × colour variant is drawn once into a shared atlas canvas (front
 * face + a darker back face). Particles are then a single `drawImage` each,
 * and every draw samples the same source image, which keeps the GPU path hot.
 */
export interface Sprite {
  /** Front face source rect (device px in the atlas). */
  fx: number
  fy: number
  /** Back face source rect. */
  bx: number
  by: number
  sw: number
  sh: number
  /** Drawn size relative to the particle's size (longest side → 1, plus padding). */
  uw: number
  uh: number
}

const PAD = 2 // transparent border so bilinear sampling never bleeds between sprites
const BACK_SHADE = 'rgba(0,0,0,0.3)'

export class Atlas {
  canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private scratch: HTMLCanvasElement
  private sctx: CanvasRenderingContext2D
  readonly sprites: Sprite[] = []
  private keys = new Map<string, number>()
  private shelfX = 0
  private shelfY = 0
  private shelfH = 0

  constructor() {
    this.canvas = document.createElement('canvas')
    this.canvas.width = 2048
    this.canvas.height = 256
    this.ctx = this.canvas.getContext('2d')!
    this.scratch = document.createElement('canvas')
    this.sctx = this.scratch.getContext('2d', { willReadFrequently: false })!
  }

  /** Sprite index for this shape/colour at roughly `px` device pixels (longest side). */
  get(shape: Shape, color: ColorSpec | null, px: number): number {
    px = Math.min(256, Math.max(16, Math.ceil(px / 8) * 8))
    const key = `${shape.id}|${px}|${color == null ? '' : typeof color === 'string' ? color : JSON.stringify(color)}`
    const hit = this.keys.get(key)
    if (hit !== undefined) return hit
    const index = this.bake(shape, color, px)
    this.keys.set(key, index)
    return index
  }

  get size() {
    return this.sprites.length
  }

  private bake(shape: Shape, color: ColorSpec | null, px: number): number {
    const a = shape.aspect
    const bw = Math.max(1, Math.round(a >= 1 ? px : px * a))
    const bh = Math.max(1, Math.round(a >= 1 ? px / a : px))
    const sw = bw + PAD * 2
    const sh = bh + PAD * 2

    // Draw on a scratch canvas so shapes can use unbounded composite ops freely.
    const s = this.scratch
    if (s.width < sw || s.height < sh) {
      s.width = Math.max(s.width, sw)
      s.height = Math.max(s.height, sh)
    }
    const c = this.sctx
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.globalCompositeOperation = 'source-over'
    c.globalAlpha = 1
    c.clearRect(0, 0, s.width, s.height)
    c.translate(PAD, PAD)
    shape.draw(c, bw, bh, this.fills(c, shape, color, bw, bh))
    c.setTransform(1, 0, 0, 1, 0, 0)

    const [fx, fy] = this.alloc(sw * 2, sh)
    const bx = fx + sw
    const by = fy
    this.ctx.drawImage(s, 0, 0, sw, sh, fx, fy, sw, sh)

    // Back face: same piece, shaded.
    c.globalCompositeOperation = 'source-atop'
    c.fillStyle = BACK_SHADE
    c.fillRect(0, 0, sw, sh)
    c.globalCompositeOperation = 'source-over'
    this.ctx.drawImage(s, 0, 0, sw, sh, bx, by, sw, sh)

    this.sprites.push({ fx, fy, bx, by, sw, sh, uw: sw / px, uh: sh / px })
    return this.sprites.length - 1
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
