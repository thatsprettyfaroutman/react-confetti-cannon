import { Atlas } from './atlas'
import { resolveConfig } from './defaults'
import type { Anchor, Cannon, ConfettiConfig, FireOptions, ResolvedConfig } from './types'

export interface EngineOptions {
  /** CSS z-index of the shared canvas. */
  zIndex: number
  /** Hard cap on live pieces; extra spawns are dropped. */
  maxParticles: number
  /** Device pixel ratio cap (3× phones render at 2× by default). */
  maxDpr: number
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

const FADE = 0.6 // seconds of fade-out at the end of a piece's lifetime
const TAU = Math.PI * 2
const DEG = Math.PI / 180
const rand = (a: number, b: number) => a + Math.random() * (b - a)
const sign = () => (Math.random() < 0.5 ? -1 : 1)

interface Group {
  alive: number
  emitting: number
  resolve: () => void
}

/** Everything a fire needs to spawn pieces, resolved once up front. */
interface Job {
  group: number
  cfg: ResolvedConfig
  anchor: Anchor
  /** Viewport height at fire time; power/gravity are relative to it. */
  vh: number
  /** Per shape: weight and its sprite indices (one per colour). */
  pool: { weight: number; sprites: number[]; glide: boolean; scale: number }[]
  totalWeight: number
}

interface Stream {
  job: Job
  /** Pieces per cannon per second. */
  rate: number
  left: number
  carry: number
}

class Particles {
  cap = 0
  n = 0
  x = new Float32Array(0)
  y = new Float32Array(0)
  vx = new Float32Array(0)
  vy = new Float32Array(0)
  rot = new Float32Array(0)
  vrot = new Float32Array(0)
  flip = new Float32Array(0)
  vflip = new Float32Array(0)
  size = new Float32Array(0)
  drag = new Float32Array(0)
  grav = new Float32Array(0)
  phase = new Float32Array(0)
  freq = new Float32Array(0)
  sway = new Float32Array(0)
  rock = new Float32Array(0)
  age = new Float32Array(0)
  life = new Float32Array(0)
  sprite = new Uint16Array(0)
  group = new Uint32Array(0)

  ensure(min: number) {
    if (min <= this.cap) return
    const cap = Math.max(256, this.cap * 2, min)
    for (const k of Object.keys(this) as (keyof Particles)[]) {
      const a = this[k]
      if (ArrayBuffer.isView(a)) {
        const next = new (a.constructor as Float32ArrayConstructor)(cap)
        next.set(a as Float32Array)
        ;(this as Record<string, unknown>)[k] = next
      }
    }
    this.cap = cap
  }
}

export class Engine {
  options: EngineOptions = { zIndex: 2147483000, maxParticles: 5000, maxDpr: 2 }

  private canvas?: HTMLCanvasElement
  private ctx?: CanvasRenderingContext2D
  private atlas?: Atlas
  private p = new Particles()
  private streams: Stream[] = []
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

    await Promise.all(cfg.shapes.map((s) => s.load?.()))
    if (cfg.delay > 0) await new Promise((r) => setTimeout(r, cfg.delay * 1000))

    this.mount()
    this.updateDpr()
    const job = this.prepare(cfg, opts.anchor)

    return new Promise<void>((resolve) => {
      this.groups.set(job.group, { alive: 0, emitting: cfg.stream > 0 ? 1 : 0, resolve })
      const origins = this.origins(job)
      for (let c = 0; c < cfg.cannons.length; c++) {
        for (let i = 0; i < cfg.burst; i++) this.spawn(job, cfg.cannons[c], origins[c], Math.random() * 0.016)
      }
      if (cfg.stream > 0) {
        this.streams.push({ job, rate: cfg.stream / Math.max(0.001, cfg.streamDuration), left: cfg.stream, carry: 0 })
      }
      this.settle(job.group)
      this.start()
    })
  }

  /** Bake sprites ahead of time so the first fire doesn't pay for it. */
  async preload(config?: ConfettiConfig) {
    if (typeof window === 'undefined') return
    const cfg = resolveConfig(config)
    await Promise.all(cfg.shapes.map((s) => s.load?.()))
    this.updateDpr()
    this.prepare(cfg, null)
  }

  /** Remove every piece immediately. Pending fire() promises resolve. */
  clear() {
    this.p.n = 0
    this.streams.length = 0
    for (const g of this.groups.values()) g.resolve()
    this.groups.clear()
    this.stop()
  }

  stats(): ConfettiStats {
    return {
      particles: this.p.n,
      running: this.raf !== 0,
      sprites: this.atlas?.size ?? 0,
      frameMs: this.frameMs,
      fps: this.raf ? this.fps : 0,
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
    })
    document.body.appendChild(c)
    this.ctx = c.getContext('2d')!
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
    this.needsResize = false
  }

  private onResize = () => {
    this.needsResize = true
  }

  private start() {
    if (this.raf) return
    this.canvas!.style.display = 'block'
    this.needsResize = true
    window.addEventListener('resize', this.onResize)
    this.last = performance.now()
    this.fps = 0
    this.raf = requestAnimationFrame(this.tick)
  }

  private stop() {
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
    window.removeEventListener('resize', this.onResize)
    const c = this.canvas
    if (c) {
      // Release the backing store while idle.
      c.width = 0
      c.height = 0
      c.style.display = 'none'
    }
  }

  private prepare(cfg: ResolvedConfig, anchor: Anchor): Job {
    const atlas = (this.atlas ??= new Atlas())
    const px = cfg.size[1] * this.dpr
    let totalWeight = 0
    const pool = cfg.shapes.map((shape) => {
      const colors = shape.tintable ? (shape.colors ?? cfg.colors) : [null]
      const sprites = colors.map((color) => atlas.get(shape, color, px * shape.scale))
      totalWeight += shape.weight
      return { weight: shape.weight, sprites, glide: shape.motion === 'glide', scale: shape.scale }
    })
    return {
      group: this.nextGroup++,
      cfg,
      anchor,
      vh: window.innerHeight,
      pool,
      totalWeight,
    }
  }

  /** Viewport position of each cannon right now (anchors can move/scroll). */
  private origins(job: Job): { x: number; y: number }[] {
    const box = anchorRect(job.anchor)
    return job.cfg.cannons.map((c) => ({ x: box.left + c.x * box.width, y: box.top + c.y * box.height }))
  }

  private spawn(job: Job, cannon: Cannon, o: { x: number; y: number }, preRoll: number) {
    const p = this.p
    if (p.n >= this.options.maxParticles) return
    p.ensure(p.n + 1)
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
    const i = p.n++
    const a = (cannon.angle + rand(-0.5, 0.5) * cannon.spread) * DEG
    const speed = cannon.power * vh * (1 - Math.random() * cfg.powerVariance)
    const vx = Math.sin(a) * speed
    const vy = -Math.cos(a) * speed
    const glide = shape.glide

    p.x[i] = o.x + vx * preRoll
    p.y[i] = o.y + vy * preRoll
    p.vx[i] = vx
    p.vy[i] = vy
    p.rot[i] = Math.random() * TAU
    p.vrot[i] = sign() * rand(1, 5) * cfg.spin * (glide ? 1.5 : 1)
    p.flip[i] = Math.random() * TAU
    p.vflip[i] = sign() * (glide ? rand(0.3, 1.2) : rand(3, 10)) * cfg.spin
    p.size[i] = rand(cfg.size[0], cfg.size[1]) * shape.scale
    p.drag[i] = cfg.drag * rand(0.8, 1.25)
    p.grav[i] = cfg.gravity * vh
    p.phase[i] = Math.random() * TAU
    p.freq[i] = glide ? rand(1.5, 3) : rand(2, 5)
    p.sway[i] = cfg.flutter * vh * (glide ? 0.6 : 0.35) * rand(0.5, 1)
    p.rock[i] = glide ? cfg.flutter * rand(0.3, 0.6) : 0
    p.age[i] = 0
    p.life[i] = cfg.lifetime * rand(0.85, 1)
    p.sprite[i] = shape.sprites[(Math.random() * shape.sprites.length) | 0]
    p.group[i] = job.group
    this.groups.get(job.group)!.alive++
  }

  /** Resolve a group's promise once nothing of it is alive or pending. */
  private settle(id: number) {
    const g = this.groups.get(id)
    if (g && g.alive <= 0 && g.emitting <= 0) {
      this.groups.delete(id)
      g.resolve()
    }
  }

  private tick = (now: number) => {
    const t0 = performance.now()
    const raw = (now - this.last) / 1000
    if (raw > 0) this.fps = this.fps ? this.fps * 0.9 + 0.1 / raw : 1 / raw
    // Clamp so a hitch or a background tab means slow-mo, not a teleport.
    const dt = Math.min(0.05, Math.max(0, raw))
    this.last = now
    if (this.needsResize) this.resize()

    this.emit(dt)
    this.stepAndDraw(dt)

    this.frameMs = performance.now() - t0
    if (this.p.n === 0 && this.streams.length === 0) this.stop()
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
        const cannons = st.job.cfg.cannons
        while (count-- > 0) {
          for (let c = 0; c < cannons.length; c++) this.spawn(st.job, cannons[c], origins[c], Math.random() * dt)
        }
      }
      if (st.left <= 0) {
        this.streams.splice(s, 1)
        const g = this.groups.get(st.job.group)
        if (g) g.emitting--
        this.settle(st.job.group)
      }
    }
  }

  private stepAndDraw(dt: number) {
    const p = this.p
    const ctx = this.ctx!
    const atlas = this.atlas!.canvas
    const sprites = this.atlas!.sprites
    const dpr = this.dpr
    const w = this.w
    const h = this.h
    const glideDamp = Math.exp(-2.5 * dt)

    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = 1
    ctx.clearRect(0, 0, this.canvas!.width, this.canvas!.height)
    let alpha = 1

    // Update and compact in one pass. Compacting (instead of swap-remove)
    // keeps draw order stable, so pieces never pop in front of each other.
    let out = 0
    const n = p.n
    for (let i = 0; i < n; i++) {
      const age = p.age[i] + dt
      const size = p.size[i]
      let x = p.x[i]
      let y = p.y[i]
      let vx = p.vx[i]
      let vy = p.vy[i]
      let phase = p.phase[i]
      let vrot = p.vrot[i]

      const damp = Math.exp(-p.drag[i] * dt)
      vx = vx * damp + p.sway[i] * Math.sin(phase) * dt
      vy = vy * damp + p.grav[i] * dt
      x += vx * dt
      y += vy * dt
      phase += p.freq[i] * dt
      const rock = p.rock[i]
      if (rock !== 0) vrot *= glideDamp
      const rot = p.rot[i] + vrot * dt
      const flip = p.flip[i] + p.vflip[i] * dt

      const life = p.life[i]
      const dead = age >= life || (y > h + size * 2 && vy > 0) || x < -w * 0.5 || x > w * 1.5
      if (dead) {
        const gid = p.group[i]
        const g = this.groups.get(gid)
        if (g) {
          g.alive--
          this.settle(gid)
        }
        continue
      }

      if (out !== i) {
        p.size[out] = size
        p.drag[out] = p.drag[i]
        p.grav[out] = p.grav[i]
        p.vflip[out] = p.vflip[i]
        p.freq[out] = p.freq[i]
        p.sway[out] = p.sway[i]
        p.rock[out] = rock
        p.life[out] = life
        p.sprite[out] = p.sprite[i]
        p.group[out] = p.group[i]
      }
      p.x[out] = x
      p.y[out] = y
      p.vx[out] = vx
      p.vy[out] = vy
      p.phase[out] = phase
      p.vrot[out] = vrot
      p.rot[out] = rot
      p.flip[out] = flip
      p.age[out] = age
      out++

      // Off-screen (e.g. still rising above the top): simulate, don't draw.
      if (y < -size || y > h + size || x < -size || x > w + size) continue

      const a = age > life - FADE ? Math.max(0, (life - age) / FADE) : 1
      if (a !== alpha) ctx.globalAlpha = alpha = a

      const sp = sprites[p.sprite[out - 1]]
      const fs = Math.cos(flip)
      const r = rock !== 0 ? rot - rock * Math.cos(phase) : rot
      const c = Math.cos(r)
      const s = Math.sin(r)
      const sx = fs * sp.uw * size * dpr
      const sy = sp.uh * size * dpr
      ctx.setTransform(c * sx, s * sx, -s * sy, c * sy, x * dpr, y * dpr)
      if (fs >= 0) ctx.drawImage(atlas, sp.fx, sp.fy, sp.sw, sp.sh, -0.5, -0.5, 1, 1)
      else ctx.drawImage(atlas, sp.bx, sp.by, sp.sw, sp.sh, -0.5, -0.5, 1, 1)
    }
    p.n = out
  }
}

export function anchorRect(anchor: Anchor): { left: number; top: number; width: number; height: number } {
  const a = typeof anchor === 'function' ? anchor() : anchor
  if (a && 'getBoundingClientRect' in a) return a.getBoundingClientRect()
  if (a) return a
  return { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }
}
