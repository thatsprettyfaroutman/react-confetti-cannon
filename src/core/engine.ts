import { Atlas } from './atlas'
import { resolveConfig } from './defaults'
import { featherTransform, initFeather, stepFeather, type FeatherMeta } from './feather'
import * as P from './pool'
import { Sound } from './sound'
import type { Anchor, Cannon, CannonClip, ConfettiConfig, FireOptions, ResolvedConfig } from './types'

export interface EngineOptions {
  /** CSS z-index of the shared canvas. */
  zIndex: number
  /** Hard cap on live pieces; extra spawns are dropped. */
  maxParticles: number
  /** Device pixel ratio cap (3× phones render at 2× by default). */
  maxDpr: number
  /** Master volume for `sound` configs, 0–1 (0 mutes everything). Default 1. */
  volume: number
}

export interface ConfettiStats {
  particles: number
  running: boolean
  sprites: number
  /** Milliseconds spent simulating + drawing the last frame. */
  frameMs: number
  /** Smoothed frame rate while running. */
  fps: number
}

export interface PreviewPath {
  kind: 'tumble' | 'feather'
  /** Fraction of full power this path was launched with. */
  power: number
  points: { x: number; y: number }[]
}

const FADE = 0.6 // seconds of fade-out at the end of a piece's lifetime
const TAU = Math.PI * 2
const DEG = Math.PI / 180
const S = P.STRIDE
const rand = (a: number, b: number) => a + Math.random() * (b - a)
const sign = () => (Math.random() < 0.5 ? -1 : 1)
const SYMMETRIC: FeatherMeta = { cx: 0, cy: -0.05, suu: 0.03, svv: 0.05, bx: 0, by: 0.45, tx: 0, ty: -0.45 }

/** A canvas pieces can be drawn on: the default top canvas (id 0) or a <ConfettiLayer>. */
interface Target {
  id: number
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D
  /** Canvas position in the viewport (layers can sit inside transformed parents). */
  ox: number
  oy: number
  alpha: number
}

interface Group {
  alive: number
  emitting: number
  resolve: () => void
}

interface PoolShape {
  weight: number
  sprites: number[]
  /** Cumulative colour weights (normalised to 1), or null for an even pick. */
  cum: number[] | null
  feather: boolean
  scale: number
}

/** Everything a fire needs to spawn pieces, resolved once up front. */
interface Job {
  group: number
  cfg: ResolvedConfig
  anchor: Anchor
  /** `FireOptions.key`, for stop(key). */
  key: unknown
  /** Clip slot id per cannon (-1 = no clip). */
  clips: number[]
  /** Viewport height at fire time; power/gravity are relative to it. */
  vh: number
  pool: PoolShape[]
  totalWeight: number
  /** Layer target ids: where pieces start, and where they move once falling (-1 = stay). */
  rise: number
  fall: number
}

/** A cannon's `clip`, ready to draw, for as long as its fire has pieces. */
interface ClipSlot {
  group: number
  anchor: Anchor
  path: Path2D
  rule: CanvasFillRule
  vx: number
  vy: number
  vw: number
  vh: number
  /** The anchor's box, measured once per frame (null = gone: draw unclipped). */
  frame: number
  box: Box | null
}

/** Something pieces can be drawn into: a Target, or the scratch canvas for clipped pieces. */
interface Surface {
  ctx: CanvasRenderingContext2D
  ox: number
  oy: number
  alpha: number
}

interface Stream {
  job: Job
  /** Pieces per cannon per second. */
  rate: number
  left: number
  carry: number
}

export class Engine {
  options: EngineOptions = { zIndex: 2147483000, maxParticles: 5000, maxDpr: 2, volume: 1 }

  private canvas?: HTMLCanvasElement
  private front?: Target
  private layers = new Map<string, Target>()
  private targets: (Target | undefined)[] = []
  private nextLayerId = 1
  private atlas?: Atlas
  private pool = new P.Pool()
  private streams: Stream[] = []
  /** Fires still loading or waiting out their delay; stop()/clear() cancel them. */
  private pending = new Set<{ key: unknown; cancelled: boolean }>()
  private groups = new Map<number, Group>()
  private nextGroup = 1
  private raf = 0
  private last = 0
  private dpr = 1
  private w = 0
  private h = 0
  private needsResize = true
  private frameMs = 0
  private fps = 0
  private reducedMotion?: MediaQueryList
  private m = new Float32Array(7)
  /** Transform of the last drawn piece (device px), for the clipped pass's bounds. */
  private lastM = new Float64Array(6)
  private clips = new Map<number, ClipSlot>()
  private nextClip = 0
  private frame = 0
  /** Clipped pieces deferred this frame: pool offset, alpha, pairs. */
  private deferred: number[] = []
  private scratch?: Surface & { canvas: HTMLCanvasElement }
  private sound = new Sound()

  /** Fire confetti. Resolves when the last piece of this fire is gone. */
  async fire(config?: ConfettiConfig, opts: FireOptions = {}): Promise<void> {
    if (typeof window === 'undefined') return
    const cfg = resolveConfig(config)

    this.reducedMotion ??= window.matchMedia('(prefers-reduced-motion: reduce)')
    if (this.reducedMotion.matches && cfg.reducedMotion !== 'ignore') {
      if (cfg.reducedMotion === 'skip') return
      cfg.burst = Math.ceil(cfg.burst / 4)
      cfg.stream = 0
    }
    // Synchronously, while we're still inside the click: autoplay rules.
    if (cfg.sound && this.options.volume > 0) this.sound.unlock()

    const ticket = { key: opts.key, cancelled: false }
    this.pending.add(ticket)
    try {
      await Promise.all([...cfg.shapes.map((s) => s.load?.()), this.sound.load(cfg.sound)])
      if (cfg.delay > 0) await new Promise((r) => setTimeout(r, cfg.delay * 1000))
    } finally {
      this.pending.delete(ticket)
    }
    if (ticket.cancelled) return

    // An anchor that's gone (removed, hidden, nothing matches) fires nothing,
    // rather than firing relative to the whole screen.
    const anchor = cfg.anchor ?? opts.anchor
    const box = anchorBox(anchor)
    if (!box) {
      console.warn('[react-confetti-cannon] anchor not found (removed, hidden or no match), nothing fired:', anchor)
      return
    }

    this.mount()
    this.raise()
    this.updateDpr()
    const job = this.prepare(cfg, anchor, opts.key)
    job.clips = cfg.cannons.map((c) => this.addClip(job, c.clip))

    return new Promise<void>((resolve) => {
      this.groups.set(job.group, { alive: 0, emitting: cfg.stream > 0 ? 1 : 0, resolve })
      const origins = this.origins(job, box)!
      for (let c = 0; c < cfg.cannons.length; c++) {
        for (let i = 0; i < cfg.burst; i++) this.spawn(job, c, origins[c], Math.random() * 0.016)
      }
      if (cfg.stream > 0) {
        this.streams.push({ job, rate: cfg.stream / Math.max(0.001, cfg.streamDuration), left: cfg.stream, carry: 0 })
      }
      if (cfg.sound) {
        const pans = origins.map((o) => ((o.x / window.innerWidth) * 2 - 1) * 0.7)
        this.sound.play(cfg.sound, { pans, burst: cfg.burst, master: this.options.volume })
      }
      this.settle(job.group)
      this.start()
    })
  }

  /** Bake sprites ahead of time so the first fire doesn't pay for it. */
  async preload(config?: ConfettiConfig) {
    if (typeof window === 'undefined') return
    const cfg = resolveConfig(config)
    await Promise.all([...cfg.shapes.map((s) => s.load?.()), this.sound.load(cfg.sound)])
    this.updateDpr()
    this.prepare(cfg, null)
  }

  /**
   * Stop launching: running streams end, and fires still waiting on their
   * `delay` are cancelled. Pieces already in the air keep flying and fall
   * as usual. With a key, only fires made with that `FireOptions.key` stop.
   */
  stop(key?: unknown) {
    const match = (k: unknown) => key === undefined || k === key
    for (const t of this.pending) if (match(t.key)) t.cancelled = true
    for (let s = this.streams.length - 1; s >= 0; s--) if (match(this.streams[s].job.key)) this.endStream(s)
  }

  /** Remove every piece immediately (and cancel pending fires). Pending fire() promises resolve. */
  clear() {
    for (const t of this.pending) t.cancelled = true
    this.pool.n = 0
    this.streams.length = 0
    for (const g of this.groups.values()) g.resolve()
    this.groups.clear()
    this.clips.clear()
    this.sleep()
  }

  stats(): ConfettiStats {
    return {
      particles: this.pool.n,
      running: this.raf !== 0,
      sprites: this.atlas?.size ?? 0,
      frameMs: this.frameMs,
      fps: this.raf ? this.fps : 0,
    }
  }

  /**
   * Where a typical piece from this cannon flies (no randomness, no air
   * currents), for the editor. One path per motion type and power fraction.
   */
  preview(config: ConfettiConfig, cannon: Cannon, origin: { x: number; y: number }, powers: number[]): PreviewPath[] {
    const cfg = resolveConfig(config)
    const vh = window.innerHeight
    const out: PreviewPath[] = []
    const size = (cfg.size[0] + cfg.size[1]) / 2
    const motionOf = (s: (typeof cfg.shapes)[number]) => cfg.motion ?? s.motion
    const kinds = new Set(cfg.shapes.map(motionOf))
    for (const kind of kinds) {
      const shape = cfg.shapes.find((s) => motionOf(s) === kind)!
      for (const power of powers) {
        const d = new Float32Array(S)
        const a = cannon.angle * DEG
        const speed = cannon.power * vh * power
        d[P.X] = origin.x
        d[P.Y] = origin.y
        d[P.VX] = Math.sin(a) * speed
        d[P.VY] = -Math.cos(a) * speed
        d[P.SIZE] = size * shape.scale
        d[P.GRAV] = cfg.gravity * vh
        d[P.DRAG] = cfg.drag
        const feather = kind === 'feather'
        if (feather) {
          const meta = this.atlas?.metaFor(shape.id) ?? SYMMETRIC
          const s = d[P.SIZE]
          const qw = shape.aspect >= 1 ? s : s * shape.aspect
          const qh = shape.aspect >= 1 ? s / shape.aspect : s
          initFeather(d, 0, meta, cfg.feather, vh, qw, qh, false)
        }
        const points: { x: number; y: number }[] = [{ x: d[P.X], y: d[P.Y] }]
        const dt = 1 / 60
        for (let t = 0; t < 8; t += dt) {
          if (feather) stepFeather(d, 0, dt, t)
          else stepTumble(d, 0, dt)
          points.push({ x: d[P.X], y: d[P.Y] })
          if (d[P.Y] > vh + 40 && d[P.VY] > 0) break
        }
        out.push({ kind, power, points })
      }
    }
    return out
  }

  /**
   * Register a named canvas (see <ConfettiLayer>). Pieces fired with
   * `layer: 'name'` or `layer: { rise: 'name', fall: 'front' }` draw on it.
   */
  registerLayer(name: string, canvas: HTMLCanvasElement) {
    const t: Target = { id: this.nextLayerId++, canvas, ctx: canvas.getContext('2d')!, ox: 0, oy: 0, alpha: 1 }
    this.layers.set(name, t)
    this.targets[t.id] = t
    canvas.width = 0
    canvas.height = 0
    if (this.raf) {
      canvas.style.display = 'block'
      this.needsResize = true
    } else canvas.style.display = 'none'
    return () => {
      if (this.layers.get(name) === t) this.layers.delete(name)
      this.targets[t.id] = undefined
    }
  }

  // ---------------------------------------------------------------------------

  private mount() {
    if (this.canvas?.isConnected) return
    const c = (this.canvas ??= document.createElement('canvas'))
    c.setAttribute('aria-hidden', 'true')
    c.dataset.confettiCannon = ''
    Object.assign(c.style, {
      position: 'fixed',
      inset: '0',
      width: '100%',
      height: '100%',
      pointerEvents: 'none',
      zIndex: String(this.options.zIndex),
      display: 'none',
      // Neutralise popover UA styles for when the canvas joins the top layer (see raise()).
      margin: '0',
      padding: '0',
      border: '0',
      background: 'transparent',
      overflow: 'visible',
      maxWidth: 'none',
      maxHeight: 'none',
    })
    document.body.appendChild(c)
    this.front = { id: 0, canvas: c, ctx: c.getContext('2d')!, ox: 0, oy: 0, alpha: 1 }
    this.targets[0] = this.front
  }

  /**
   * Native modal <dialog>s and popovers render in the browser's top layer, above
   * any z-index. While one is open, the canvas joins the top layer too (as a
   * manual popover, re-shown on every fire so it lands above the newest one).
   * Otherwise it stays a plain fixed canvas, under the editor.
   */
  private raise() {
    const c = this.canvas!
    if (typeof c.showPopover !== 'function') return
    let top = false
    try {
      top = !!document.querySelector(':modal, :popover-open:not([data-confetti-cannon])')
    } catch {
      // :modal / :popover-open unsupported: no top layer to worry about either.
    }
    if (c.matches(':popover-open')) c.hidePopover()
    if (top) {
      c.popover = 'manual'
      c.showPopover()
    } else c.removeAttribute('popover')
  }

  private updateDpr() {
    this.dpr = Math.min(window.devicePixelRatio || 1, this.options.maxDpr)
  }

  private resize() {
    const c = this.canvas!
    this.updateDpr()
    const r = c.getBoundingClientRect()
    this.w = r.width
    this.h = r.height
    c.width = Math.round(r.width * this.dpr)
    c.height = Math.round(r.height * this.dpr)
    for (const t of this.layers.values()) this.fitLayer(t, true)
    this.needsResize = false
  }

  /** Track a layer canvas's position (and size, when it changes). */
  private fitLayer(t: Target, force = false) {
    const r = t.canvas.getBoundingClientRect()
    t.ox = r.left
    t.oy = r.top
    const w = Math.round(r.width * this.dpr)
    const h = Math.round(r.height * this.dpr)
    if (force || t.canvas.width !== w || t.canvas.height !== h) {
      t.canvas.width = w
      t.canvas.height = h
    }
  }

  private onResize = () => {
    this.needsResize = true
  }

  private start() {
    if (this.raf) return
    this.canvas!.style.display = 'block'
    for (const t of this.layers.values()) t.canvas.style.display = 'block'
    this.needsResize = true
    window.addEventListener('resize', this.onResize)
    this.last = performance.now()
    this.fps = 0
    this.raf = requestAnimationFrame(this.tick)
  }

  /** Stop the frame loop and hide the canvases (nothing left to animate). */
  private sleep() {
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
    window.removeEventListener('resize', this.onResize)
    if (this.canvas?.matches(':popover-open')) this.canvas.hidePopover()
    // Release the backing stores while idle.
    for (const c of [this.canvas, ...[...this.layers.values()].map((t) => t.canvas)]) {
      if (!c) continue
      c.width = 0
      c.height = 0
      c.style.display = 'none'
    }
    if (this.scratch) {
      this.scratch.canvas.width = this.scratch.canvas.height = 0
      this.scratch.alpha = 1
    }
  }

  private prepare(cfg: ResolvedConfig, anchor: Anchor, key?: unknown): Job {
    const atlas = (this.atlas ??= new Atlas())
    const px = cfg.size[1] * this.dpr
    let totalWeight = 0
    const pool = cfg.shapes.map((shape) => {
      const colors = shape.tintable ? (shape.colors ?? cfg.colors) : [null]
      const motion = cfg.motion ?? shape.motion
      const sprites = colors.map((color) => atlas.get(shape, color, px * shape.scale, motion))
      totalWeight += shape.weight
      // colorWeights line up with the global palette; shapes with their own colours pick evenly.
      const w = shape.tintable && !shape.colors ? cfg.colorWeights : undefined
      return { weight: shape.weight, sprites, cum: cumulative(w, sprites.length), feather: motion === 'feather', scale: shape.scale }
    })
    const idOf = (name: string) => (name === 'front' ? 0 : (this.layers.get(name)?.id ?? 0))
    const l = cfg.layer
    const rise = typeof l === 'string' ? idOf(l) : l ? idOf(l.rise) : 0
    let fall = typeof l === 'object' && l ? idOf(l.fall) : -1
    if (fall === rise) fall = -1
    return { group: this.nextGroup++, cfg, anchor, key, clips: [], vh: window.innerHeight, pool, totalWeight, rise, fall }
  }

  /** Viewport position of each cannon right now (anchors can move/scroll); null once the anchor is gone. */
  private origins(job: Job, box = anchorBox(job.anchor)): { x: number; y: number }[] | null {
    if (!box) return null
    return job.cfg.cannons.map((c) => ({ x: box.left + c.x * box.width, y: box.top + c.y * box.height }))
  }

  private endStream(s: number) {
    const st = this.streams[s]
    this.streams.splice(s, 1)
    const g = this.groups.get(st.job.group)
    if (g) g.emitting--
    this.settle(st.job.group)
  }

  private spawn(job: Job, c: number, o: { x: number; y: number }, preRoll: number) {
    const cannon = job.cfg.cannons[c]
    const pool = this.pool
    if (pool.n >= this.options.maxParticles) return
    pool.ensure(pool.n + 1)
    const d = pool.d
    const { cfg, vh } = job

    // Pick a shape by weight, then a random colour of it.
    let r = Math.random() * job.totalWeight
    let shape = job.pool[0]
    for (const s of job.pool) {
      if ((r -= s.weight) <= 0) {
        shape = s
        break
      }
    }
    const b = pool.n++ * S
    const a = (cannon.angle + rand(-0.5, 0.5) * cannon.spread) * DEG
    const speed = rand(minPowerOf(cannon, cfg.powerVariance), cannon.power) * vh
    const vx = Math.sin(a) * speed
    const vy = -Math.cos(a) * speed
    const size = rand(cfg.size[0], cfg.size[1]) * shape.scale
    const sprite = shape.sprites[pickIndex(shape.cum, shape.sprites.length)]

    d[b + P.X] = o.x + vx * preRoll
    d[b + P.Y] = o.y + vy * preRoll
    d[b + P.VX] = vx
    d[b + P.VY] = vy
    d[b + P.SIZE] = size
    d[b + P.AGE] = 0
    d[b + P.LIFE] = cfg.lifetime * rand(0.85, 1)
    d[b + P.SPRITE] = sprite
    d[b + P.GROUP] = job.group
    d[b + P.LAYER] = job.rise
    d[b + P.LNEXT] = job.fall
    d[b + P.CLIP] = job.clips[c] ?? -1
    d[b + P.GRAV] = cfg.gravity * vh

    if (shape.feather) {
      d[b + P.MODE] = 1
      const sp = this.atlas!.sprites[sprite]
      initFeather(d, b, sp.meta ?? SYMMETRIC, cfg.feather, vh, sp.uw * size, sp.uh * size)
    } else {
      d[b + P.MODE] = 0
      d[b + P.ROT] = Math.random() * TAU
      d[b + P.VROT] = sign() * rand(1, 5) * cfg.spin
      d[b + P.FLIP] = Math.random() * TAU
      d[b + P.VFLIP] = sign() * rand(3, 10) * cfg.spin
      d[b + P.DRAG] = cfg.drag * rand(0.8, 1.25)
      d[b + P.PHASE] = Math.random() * TAU
      d[b + P.FREQ] = rand(2, 5)
      d[b + P.SWAY] = cfg.flutter * vh * 0.35 * rand(0.5, 1)
    }
    this.groups.get(job.group)!.alive++
  }

  /** Resolve a group's promise once nothing of it is alive or pending. */
  private settle(id: number) {
    const g = this.groups.get(id)
    if (g && g.alive <= 0 && g.emitting <= 0) {
      this.groups.delete(id)
      for (const [k, slot] of this.clips) if (slot.group === id) this.clips.delete(k)
      g.resolve()
    }
  }

  /** A slot for a cannon's clip, or -1 (no clip, viewport anchor, no Path2D, bad viewBox). */
  private addClip(job: Job, clip: CannonClip | undefined): number {
    if (!clip || job.anchor == null || job.anchor === 'viewport' || typeof Path2D === 'undefined') return -1
    const vb = clipViewBox(clip)
    if (!vb) {
      console.warn('[react-confetti-cannon] clip ignored: viewBox needs a positive width and height', clip.viewBox)
      return -1
    }
    const id = this.nextClip++
    const [vx, vy, vw, vh] = vb
    const path = new Path2D(clip.path)
    this.clips.set(id, { group: job.group, anchor: job.anchor, path, rule: clip.fillRule ?? 'nonzero', vx, vy, vw, vh, frame: -1, box: null })
    return id
  }

  /** The clip's anchor box this frame, or null when the clip doesn't apply right now. */
  private clipBox(id: number): Box | null {
    const s = this.clips.get(id)
    if (!s) return null
    if (s.frame !== this.frame) {
      s.frame = this.frame
      s.box = anchorBox(s.anchor)
    }
    return s.box
  }

  private tick = (now: number) => {
    const t0 = performance.now()
    const raw = (now - this.last) / 1000
    if (raw > 0) this.fps = this.fps ? this.fps * 0.9 + 0.1 / raw : 1 / raw
    // Clamp so a hitch or a background tab means slow-mo, not a teleport.
    const dt = Math.min(0.05, Math.max(0, raw))
    this.last = now
    this.frame++
    if (this.needsResize) this.resize()

    this.emit(dt)
    this.stepAndDraw(dt)

    this.frameMs = performance.now() - t0
    if (this.pool.n === 0 && this.streams.length === 0) this.sleep()
    else this.raf = requestAnimationFrame(this.tick)
  }

  private emit(dt: number) {
    for (let s = this.streams.length - 1; s >= 0; s--) {
      const st = this.streams[s]
      st.carry += st.rate * dt
      let count = Math.min(Math.floor(st.carry), Math.ceil(st.left))
      st.carry -= count
      st.left -= count
      if (count > 0) {
        const origins = this.origins(st.job)
        // Anchor gone (e.g. its modal closed): the stream ends, pieces in flight keep falling.
        if (!origins) {
          this.endStream(s)
          continue
        }
        const cannons = st.job.cfg.cannons
        while (count-- > 0) {
          for (let c = 0; c < cannons.length; c++) this.spawn(st.job, c, origins[c], Math.random() * dt)
        }
      }
      if (st.left <= 0) this.endStream(s)
    }
  }

  private stepAndDraw(dt: number) {
    const pool = this.pool
    const d = pool.d
    const w = this.w
    const h = this.h
    const deferred = this.deferred

    const front = this.front!
    const targets = this.targets
    for (const t of [front, ...this.layers.values()]) {
      if (t !== front) this.fitLayer(t)
      t.ctx.setTransform(1, 0, 0, 1, 0, 0)
      t.ctx.globalAlpha = t.alpha = 1
      t.ctx.clearRect(0, 0, t.canvas.width, t.canvas.height)
    }

    // Update and compact in one pass. Compacting (instead of swap-remove)
    // keeps draw order stable, so pieces never pop in front of each other.
    let out = 0
    const n = pool.n
    for (let i = 0; i < n; i++) {
      const b = i * S
      const age = d[b + P.AGE]
      const feather = d[b + P.MODE] === 1
      if (feather) stepFeather(d, b, dt, age)
      else stepTumble(d, b, dt)
      d[b + P.AGE] = age + dt
      // Behind → front once the piece tops out and starts falling (one way).
      if (d[b + P.LNEXT] >= 0 && d[b + P.VY] >= 0) {
        d[b + P.LAYER] = d[b + P.LNEXT]
        d[b + P.LNEXT] = -1
      }

      const x = d[b + P.X]
      const y = d[b + P.Y]
      const size = d[b + P.SIZE]
      const life = d[b + P.LIFE]
      if (age + dt >= life || (y > h + size * 2 && d[b + P.VY] > 0) || x < -w * 0.5 || x > w * 1.5) {
        const gid = d[b + P.GROUP]
        const g = this.groups.get(gid)
        if (g) {
          g.alive--
          this.settle(gid)
        }
        continue
      }
      const o = out * S
      if (out !== i) d.copyWithin(o, b, b + S)
      out++

      // Off-screen (e.g. still rising above the top): simulate, don't draw.
      if (y < -size || y > h + size || x < -size || x > w + size) continue

      const a = age > life - FADE ? Math.max(0, (life - age) / FADE) : 1
      // Pieces of a cannon with a clip get their own pass, below.
      const clip = d[o + P.CLIP]
      if (clip >= 0 && this.clipBox(clip)) {
        deferred.push(o, a)
        continue
      }
      this.drawPiece(targets[d[o + P.LAYER]] ?? front, o, a)
    }
    pool.n = out
    if (deferred.length) this.drawClipped()
  }

  /** Draw the piece at pool offset `o` (also leaves its transform in lastM). */
  private drawPiece(t: Surface, o: number, a: number) {
    const d = this.pool.d
    const dpr = this.dpr
    const ctx = t.ctx
    const ox = t.ox * dpr
    const oy = t.oy * dpr
    if (a !== t.alpha) ctx.globalAlpha = t.alpha = a

    const sp = this.atlas!.sprites[d[o + P.SPRITE]]
    const cells = sp.cells
    const size = d[o + P.SIZE]
    const L = this.lastM
    let k: number
    if (d[o + P.MODE] === 1) {
      const m = this.m
      featherTransform(d, o, sp.uw * size, sp.uh * size, d[o + P.AGE], dpr, m)
      L[0] = m[0]
      L[1] = m[1]
      L[2] = m[2]
      L[3] = m[3]
      L[4] = m[4] - ox
      L[5] = m[5] - oy
      k = m[6] * 2
    } else {
      const fs = Math.cos(d[o + P.FLIP])
      const r = d[o + P.ROT]
      const c = Math.cos(r)
      const s = Math.sin(r)
      const sx = fs * sp.uw * size * dpr
      const sy = sp.uh * size * dpr
      L[0] = c * sx
      L[1] = s * sx
      L[2] = -s * sy
      L[3] = c * sy
      L[4] = d[o + P.X] * dpr - ox
      L[5] = d[o + P.Y] * dpr - oy
      k = fs >= 0 ? 0 : 2
    }
    ctx.setTransform(L[0], L[1], L[2], L[3], L[4], L[5])
    ctx.drawImage(this.atlas!.canvas, cells[k], cells[k + 1], sp.sw, sp.sh, -0.5, -0.5, 1, 1)
  }

  /**
   * Pieces of cannons with a `clip`. Canvas 2D can't clip to the outside of a
   * path, so per clip and canvas: draw the pieces on a scratch canvas, erase
   * the shape there (destination-out, with the clip's own fill rule), and copy
   * the touched region over. Exact for any path and fill rule, and a clip only
   * ever hides its own cannon's pieces. They draw over that canvas's other pieces.
   */
  private drawClipped() {
    const list = this.deferred
    const d = this.pool.d
    const dpr = this.dpr
    const front = this.front!
    for (let i = 0; i < list.length; i += 2) {
      const first = list[i]
      if (first < 0) continue
      const id = d[first + P.CLIP]
      const t = this.targets[d[first + P.LAYER]] ?? front
      const slot = this.clips.get(id)!
      const box = slot.box!
      const W = t.canvas.width
      const H = t.canvas.height
      const sc = this.scratchFor(W, H)
      sc.ox = t.ox
      sc.oy = t.oy

      // This clip's pieces on this canvas, and the device-pixel box they cover.
      let x0 = Infinity
      let y0 = Infinity
      let x1 = -Infinity
      let y1 = -Infinity
      for (let j = i; j < list.length; j += 2) {
        const o = list[j]
        if (o < 0 || d[o + P.CLIP] !== id || (this.targets[d[o + P.LAYER]] ?? front) !== t) continue
        list[j] = -1
        this.drawPiece(sc, o, list[j + 1])
        const L = this.lastM
        const hx = (Math.abs(L[0]) + Math.abs(L[2])) / 2 + 2
        const hy = (Math.abs(L[1]) + Math.abs(L[3])) / 2 + 2
        if (L[4] - hx < x0) x0 = L[4] - hx
        if (L[4] + hx > x1) x1 = L[4] + hx
        if (L[5] - hy < y0) y0 = L[5] - hy
        if (L[5] + hy > y1) y1 = L[5] + hy
      }

      const ctx = sc.ctx
      const sx = (box.width / slot.vw) * dpr
      const sy = (box.height / slot.vh) * dpr
      ctx.globalCompositeOperation = 'destination-out'
      ctx.globalAlpha = sc.alpha = 1
      ctx.setTransform(sx, 0, 0, sy, (box.left - t.ox) * dpr - slot.vx * sx, (box.top - t.oy) * dpr - slot.vy * sy)
      ctx.fill(slot.path, slot.rule)
      ctx.globalCompositeOperation = 'source-over'
      ctx.setTransform(1, 0, 0, 1, 0, 0)

      const bx = Math.max(0, Math.floor(x0))
      const by = Math.max(0, Math.floor(y0))
      const bw = Math.min(W, Math.ceil(x1)) - bx
      const bh = Math.min(H, Math.ceil(y1)) - by
      if (bw > 0 && bh > 0) {
        t.ctx.setTransform(1, 0, 0, 1, 0, 0)
        if (t.alpha !== 1) t.ctx.globalAlpha = t.alpha = 1
        t.ctx.drawImage(sc.canvas, bx, by, bw, bh, bx, by, bw, bh)
      }
      // Leave the scratch clean (it can be bigger than this canvas).
      ctx.clearRect(bx, by, Math.min(sc.canvas.width, Math.ceil(x1)) - bx, Math.min(sc.canvas.height, Math.ceil(y1)) - by)
    }
    list.length = 0
  }

  private scratchFor(w: number, h: number) {
    if (!this.scratch) {
      const canvas = document.createElement('canvas')
      this.scratch = { canvas, ctx: canvas.getContext('2d')!, ox: 0, oy: 0, alpha: 1 }
    }
    const s = this.scratch
    if (s.canvas.width < w || s.canvas.height < h) {
      s.canvas.width = Math.max(s.canvas.width, w)
      s.canvas.height = Math.max(s.canvas.height, h)
      s.alpha = 1 // resizing resets the context
    }
    return s
  }
}

/** Paper confetti: linear drag, sideways sway, spin and a fake flip. */
function stepTumble(d: Float32Array, b: number, dt: number) {
  const damp = Math.exp(-d[b + P.DRAG] * dt)
  const phase = d[b + P.PHASE]
  const vx = d[b + P.VX] * damp + d[b + P.SWAY] * Math.sin(phase) * dt
  const vy = d[b + P.VY] * damp + d[b + P.GRAV] * dt
  d[b + P.VX] = vx
  d[b + P.VY] = vy
  d[b + P.X] += vx * dt
  d[b + P.Y] += vy * dt
  d[b + P.PHASE] = phase + d[b + P.FREQ] * dt
  d[b + P.ROT] += d[b + P.VROT] * dt
  d[b + P.FLIP] += d[b + P.VFLIP] * dt
}

/** Running totals of `weights` (missing entries count as 1, negatives as 0), normalised to end at 1. */
function cumulative(weights: number[] | undefined, n: number): number[] | null {
  if (!weights?.length || n < 2) return null
  let sum = 0
  const out = Array.from({ length: n }, (_, i) => (sum += Math.max(0, weights[i] ?? 1)))
  return sum > 0 ? out.map((v) => v / sum) : null
}

function pickIndex(cum: number[] | null, n: number) {
  if (!cum) return (Math.random() * n) | 0
  const r = Math.random()
  for (let i = 0; i < n; i++) if (r < cum[i]) return i
  return n - 1
}

/** Slowest launch speed of a cannon: its `minPower`, or derived from `powerVariance`. Never above `power`. */
export const minPowerOf = (c: Cannon, powerVariance: number) => Math.min(c.power, Math.max(0, c.minPower ?? c.power * (1 - powerVariance)))

/** The element (or rect) an anchor points at right now; null/undefined = the viewport. */
export function anchorTarget(anchor: Anchor): Element | DOMRect | null | undefined {
  const a = typeof anchor === 'function' ? anchor() : anchor
  if (typeof a === 'string') return a === 'viewport' ? null : document.querySelector(a)
  return a
}

type Box = { left: number; top: number; width: number; height: number }

/** A clip's viewBox as [minX, minY, width, height], or null if it has no area. */
export function clipViewBox(clip: CannonClip): [number, number, number, number] | null {
  const v = clip.viewBox
  const [x, y, w, h] = v.length === 4 ? v : [0, 0, v[0], v[1]]
  return w > 0 && h > 0 ? [x, y, w, h] : null
}
const viewportBox = (): Box => ({ left: 0, top: 0, width: window.innerWidth, height: window.innerHeight })

/**
 * The anchor's box in viewport pixels right now. No anchor (or `'viewport'`)
 * is the viewport. `null` means the anchor is gone: the element was removed
 * or is `display: none`, the selector matches nothing, the function returned
 * nothing.
 */
export function anchorBox(anchor: Anchor): Box | null {
  if (anchor == null || anchor === 'viewport') return viewportBox()
  const a = anchorTarget(anchor)
  if (!a) return null
  if (!('getBoundingClientRect' in a)) return a // a DOMRect
  if (!a.isConnected) return null
  const r = a.getBoundingClientRect()
  if (r.width === 0 && r.height === 0 && a.getClientRects().length === 0) return null // not rendered
  return r
}

/** Like anchorBox, but falls back to the viewport (for the editor's overlay). */
export const anchorRect = (anchor: Anchor): Box => anchorBox(anchor) ?? viewportBox()
