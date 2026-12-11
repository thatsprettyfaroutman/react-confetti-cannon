import type { LayerFill, Motion, Shape, ShapeOptions } from './types'

/** FNV-1a, so shapes built from the same input share sprites even when re-created every render. */
const hash = (s: string) => {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

const objectIds = new WeakMap<object, string>()
let nextObjectId = 0
const idFor = (o: object) => {
  let id = objectIds.get(o)
  if (!id) objectIds.set(o, (id = `o${nextObjectId++}`))
  return id
}

const common = (opts: ShapeOptions, motion: Motion = 'tumble') => ({
  weight: opts.weight ?? 1,
  scale: opts.scale ?? 1,
  motion: opts.motion ?? motion,
  colors: opts.colors,
  base: opts.base,
})

/** Rectangle. `aspect` = width / height. */
export function rect(opts: ShapeOptions & { aspect?: number; radius?: number } = {}): Shape {
  const aspect = opts.aspect ?? 0.6
  const radius = opts.radius ?? 0
  return {
    ...common(opts),
    id: `rect:${aspect}:${radius}`,
    aspect,
    layers: 1,
    tintable: true,
    draw(ctx, w, h, [fill]) {
      ctx.fillStyle = fill
      ctx.beginPath()
      if (radius > 0 && ctx.roundRect) ctx.roundRect(0, 0, w, h, radius * Math.min(w, h))
      else ctx.rect(0, 0, w, h)
      ctx.fill()
    },
  }
}

/** Circle, or an ellipse when `aspect` ≠ 1. */
export function circle(opts: ShapeOptions & { aspect?: number } = {}): Shape {
  const aspect = opts.aspect ?? 1
  return {
    ...common(opts),
    id: `circle:${aspect}`,
    aspect,
    layers: 1,
    tintable: true,
    draw(ctx, w, h, [fill]) {
      ctx.fillStyle = fill
      ctx.beginPath()
      ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2)
      ctx.fill()
    },
  }
}

/** Long thin strip that curls slightly. */
export function streamer(opts: ShapeOptions & { aspect?: number; curl?: number } = {}): Shape {
  const aspect = opts.aspect ?? 0.18
  const curl = opts.curl ?? 0.35
  return {
    ...common(opts),
    id: `streamer:${aspect}:${curl}`,
    aspect,
    layers: 1,
    tintable: true,
    draw(ctx, w, h, [fill]) {
      const t = w * 0.55
      const bend = w * curl * 1.5
      ctx.fillStyle = fill
      ctx.beginPath()
      ctx.moveTo(w / 2 - t / 2, 0)
      ctx.bezierCurveTo(w / 2 - t / 2 + bend, h / 3, w / 2 - t / 2 - bend, (h * 2) / 3, w / 2 - t / 2, h)
      ctx.lineTo(w / 2 + t / 2, h)
      ctx.bezierCurveTo(w / 2 + t / 2 - bend, (h * 2) / 3, w / 2 + t / 2 + bend, h / 3, w / 2 + t / 2, 0)
      ctx.closePath()
      ctx.fill()
    },
  }
}

type ViewBox = [number, number] | [number, number, number, number]

/**
 * One or more SVG path `d` strings. Each path is a colour layer, so
 * `colors: [['#fff', '#f00']]` paints layer 0 white and layer 1 red.
 */
export function path(
  d: string | string[],
  opts: ShapeOptions & { viewBox: ViewBox; fillRule?: CanvasFillRule },
): Shape {
  const ds = Array.isArray(d) ? d : [d]
  const vb = opts.viewBox.length === 2 ? [0, 0, ...opts.viewBox] : opts.viewBox
  const [vx, vy, vw, vh] = vb
  let paths: Path2D[] | undefined
  return {
    ...common(opts),
    id: `path:${hash(ds.join('|'))}:${vb.join(',')}:${opts.fillRule ?? ''}`,
    aspect: vw / vh,
    layers: ds.length,
    tintable: true,
    draw(ctx, w, h, fills) {
      paths ??= ds.map((s) => new Path2D(s))
      // Transform the path rather than the context so gradients stay in sprite space.
      const m = new DOMMatrix().scale(w / vw, h / vh).translate(-vx, -vy)
      paths.forEach((p, i) => {
        const scaled = new Path2D()
        scaled.addPath(p, m)
        ctx.fillStyle = fills[i] ?? fills[fills.length - 1]
        ctx.fill(scaled, opts.fillRule)
      })
    },
  }
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`react-confetti-cannon: failed to load ${src.slice(0, 80)}`))
    img.src = src
  })

const svgSize = (markup: string): [number, number] => {
  const vb = markup.match(/viewBox\s*=\s*["']\s*([-\d.e]+)[\s,]+([-\d.e]+)[\s,]+([-\d.e]+)[\s,]+([-\d.e]+)/i)
  if (vb) return [parseFloat(vb[3]), parseFloat(vb[4])]
  const w = markup.match(/<svg[^>]*\swidth\s*=\s*["']([\d.]+)/i)
  const h = markup.match(/<svg[^>]*\sheight\s*=\s*["']([\d.]+)/i)
  return [w ? parseFloat(w[1]) : 1, h ? parseFloat(h[1]) : 1]
}

/**
 * Any SVG as confetti: inline markup (`'<svg …>'`) or a URL (`'/logo.svg'`,
 * fetched on preload). It keeps its own colours unless it uses `currentColor`
 * or you pass `recolor: true`, which turns it into a silhouette painted with
 * the palette.
 */
export function svg(source: string, opts: ShapeOptions & { recolor?: boolean } = {}): Shape {
  const inline = /^\s*</.test(source)
  let src = ''
  let recolor = opts.recolor ?? false
  let img: HTMLImageElement | undefined
  let loading: Promise<void> | undefined
  const prep = (markup: string) => {
    recolor = opts.recolor ?? /currentColor/i.test(markup)
    const [w0, h0] = svgSize(markup)
    // Explicit size helps Firefox rasterise the SVG at the requested size.
    let out = markup
    if (!/<svg[^>]*\swidth=/i.test(out)) out = out.replace(/<svg/i, `<svg width="${w0}"`)
    if (!/<svg[^>]*\sheight=/i.test(out)) out = out.replace(/<svg/i, `<svg height="${h0}"`)
    if (recolor) out = out.replace(/currentColor/gi, '#000')
    shape.aspect = w0 / h0
    shape.tintable = recolor
    src = out
  }
  const shape: Shape & { aspect: number; tintable: boolean } = {
    ...common(opts),
    id: inline ? `svg:${hash(source)}:${opts.recolor ?? /currentColor/i.test(source)}` : `svg:${hash(source)}:${opts.recolor ?? 'auto'}`,
    aspect: 1,
    layers: 1,
    tintable: recolor,
    load() {
      return (loading ??= (async () => {
        try {
          if (!inline) {
            const res = await fetch(source)
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            prep(await res.text())
          }
          img = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(src)}`)
        } catch (e) {
          // A broken shape shouldn't break the whole fire: it just draws nothing.
          console.warn(`[react-confetti-cannon] svg(${inline ? 'inline' : source}) failed to load`, e)
        }
      })())
    },
    draw(ctx, w, h, [fill]) {
      if (!img) return
      ctx.drawImage(img, 0, 0, w, h)
      if (recolor) tint(ctx, w, h, fill)
    },
  }
  if (inline) prep(source)
  return shape
}

/** A bitmap or image URL. Pass `tint: true` to use it as a silhouette painted with the palette. */
export function image(
  source: string | HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  opts: ShapeOptions & { tint?: boolean; aspect?: number } = {},
): Shape {
  const tintable = opts.tint ?? false
  let img: HTMLImageElement | HTMLCanvasElement | ImageBitmap | undefined
  let loading: Promise<void> | undefined
  const sizeOf = (i: NonNullable<typeof img>) =>
    i instanceof HTMLImageElement ? i.naturalWidth / i.naturalHeight : i.width / i.height
  const shape: Shape & { aspect: number } = {
    ...common(opts),
    id: `img:${typeof source === 'string' ? hash(source) : idFor(source)}:${tintable}`,
    aspect: opts.aspect ?? 1,
    layers: 1,
    tintable,
    load() {
      return (loading ??= (async () => {
        if (typeof source === 'string') img = await loadImage(source)
        else {
          if (source instanceof HTMLImageElement && !source.complete) await source.decode()
          img = source
        }
        if (opts.aspect == null) shape.aspect = sizeOf(img) || 1
      })())
    },
    draw(ctx, w, h, [fill]) {
      if (!img) return
      ctx.drawImage(img, 0, 0, w, h)
      if (tintable) tint(ctx, w, h, fill)
    },
  }
  return shape
}

/** An emoji or any text glyph. Keeps its own colours. */
export function emoji(char: string, opts: Omit<ShapeOptions, 'colors'> & { font?: string } = {}): Shape {
  const font = opts.font ?? 'system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif'
  return {
    ...common(opts),
    id: `emoji:${char}:${font}`,
    aspect: 1,
    layers: 1,
    tintable: false,
    draw(ctx, w, h) {
      ctx.font = `${h * 0.82}px ${font}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(char, w / 2, h * 0.54)
    },
  }
}

function tint(ctx: CanvasRenderingContext2D, w: number, h: number, fill: LayerFill) {
  // Safe: shapes are always drawn on their own scratch canvas.
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = fill
  ctx.fillRect(0, 0, w, h)
  ctx.globalCompositeOperation = 'source-over'
}

export const defaultShapes = () => [rect({ aspect: 0.55 }), rect({ aspect: 1, weight: 0.6 }), circle({ weight: 0.4 })]
