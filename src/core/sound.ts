import type { SoundConfig } from './types'

/**
 * Party-popper sounds, synthesised into AudioBuffers: no assets, no licences,
 * and a slightly different pop each time (seeded variants × random pitch).
 * The synth functions are pure so `pnpm sound` can render them to WAV in Node.
 */

const TAU = Math.PI * 2
const POP_VARIANTS = 4
const SR = 48000

/** Seeded PRNG (mulberry32), so variants are stable between page loads. */
const prng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** State-variable filter (Zavalishin TPT): stable under per-sample cutoff sweeps. */
class Svf {
  private s1 = 0
  private s2 = 0
  bp = 0
  hp = 0
  /** k = 1/Q. */
  constructor(
    private sr: number,
    private k: number,
  ) {}
  run(x: number, fc: number) {
    const g = Math.tan((Math.PI * Math.min(fc, this.sr * 0.45)) / this.sr)
    const a1 = 1 / (1 + g * (g + this.k))
    const a2 = g * a1
    const a3 = g * a2
    const v3 = x - this.s2
    const v1 = a1 * this.s1 + a2 * v3
    const v2 = this.s2 + a2 * this.s1 + a3 * v3
    this.s1 = 2 * v1 - this.s1
    this.s2 = 2 * v2 - this.s2
    this.bp = this.k * v1 // unity gain at the centre
    this.hp = x - this.k * v1 - v2
  }
}

const normalize = (out: Float32Array, peak: number) => {
  let m = 0
  for (let i = 0; i < out.length; i++) m = Math.max(m, Math.abs(out[i]))
  if (m > 0) for (let i = 0; i < out.length; i++) out[i] *= peak / m
  return out
}

/**
 * Sparse paper ticks: short noise grains at `rate(t)` per second, through a
 * bright band-pass. Many overlapping grains = crackle; few = individual flicks.
 */
class Crackle {
  private env = 0
  private amp = 0
  private f: Svf
  private decay: number
  constructor(
    private sr: number,
    private r: () => number,
    private fc: number,
    grain = 0.0012,
  ) {
    this.f = new Svf(sr, 1.1)
    this.decay = Math.exp(-1 / (sr * grain))
  }
  next(rate: number) {
    const r = this.r
    if (r() < rate / this.sr) {
      this.env = 1
      this.amp = 0.25 + r() * 0.75
      this.fc *= 0.85 + r() * 0.3 // each flick a slightly different paper
      this.fc = Math.min(7000, Math.max(2200, this.fc))
    }
    this.env *= this.decay
    this.f.run((r() * 2 - 1) * this.env * this.amp, this.fc)
    return this.f.bp
  }
}

/** One cannon shot: crack + thump + air whoosh + paper crackle, ~0.9 s. */
export function synthPop(sr: number, seed: number): Float32Array {
  const r = prng(seed)
  const n = Math.round(sr * 0.9)
  const out = new Float32Array(n)
  const tint = 0.85 + r() * 0.3
  const crack = new Svf(sr, 1.2)
  const air = new Svf(sr, 1.3)
  const paper = new Crackle(sr, r, 4200 * tint)
  let phase = 0
  const fadeFrom = n - Math.round(sr * 0.08)
  for (let i = 0; i < n; i++) {
    const t = i / sr
    // Sharp ignition crack: high-passed noise, ~4 ms.
    crack.run(r() * 2 - 1, 1400 * tint)
    const c = crack.hp * Math.min(1, t / 0.0003) * Math.exp(-t / 0.0045)
    // Low "thoomp" of the tube: sine sweeping 190 → 50 Hz.
    phase += (TAU * (50 + 140 * Math.exp(-t / 0.02))) / sr
    const th = Math.sin(phase) * Math.min(1, t / 0.002) * Math.exp(-t / 0.055)
    // Air blast: band-passed noise sweeping down from ~3.4 kHz.
    air.run(r() * 2 - 1, 550 + 2900 * tint * Math.exp(-t / 0.11))
    const a = air.bp * (1 - Math.exp(-t / 0.006)) * Math.exp(-t / 0.17)
    // Confetti leaving the tube: dense crackle that thins out.
    const p = paper.next(1600 * Math.exp(-t / 0.09) + 70 * Math.exp(-t / 0.5))
    let s = 0.9 * c + 0.55 * th + 0.75 * a + 1.1 * p
    if (i > fadeFrom) s *= (n - i) / (n - fadeFrom)
    out[i] = s
  }
  return normalize(out, 0.9)
}

/** Seamless loop of paper spraying out (for `stream`): soft hiss + steady crackle. */
export function synthSpray(sr: number, seed: number, seconds = 1.5): Float32Array {
  const r = prng(seed)
  const len = Math.round(sr * seconds)
  const xf = Math.round(sr * 0.2)
  const tmp = new Float32Array(len + xf)
  const hiss = new Svf(sr, 1.4)
  const paper = new Crackle(sr, r, 4000)
  let wobble = 0
  for (let i = 0; i < tmp.length; i++) {
    const t = i / sr
    wobble += ((r() * 2 - 1) * 40 - wobble) / (sr * 0.05) // slow random gusts
    hiss.run(r() * 2 - 1, 2600 + 600 * Math.sin(TAU * 0.7 * t))
    tmp[i] = 0.12 * hiss.bp * (0.7 + 0.3 * Math.tanh(wobble)) + paper.next(420 * (0.8 + 0.4 * Math.tanh(wobble)))
  }
  // Equal-power crossfade of the overhang into the start, so the loop point is invisible.
  const out = tmp.subarray(0, len)
  for (let i = 0; i < xf; i++) {
    const u = i / xf
    out[i] = tmp[i] * Math.sin((u * Math.PI) / 2) + tmp[len + i] * Math.cos((u * Math.PI) / 2)
  }
  return normalize(new Float32Array(out), 0.7)
}

interface Resolved {
  volume: number
  src: string[]
  spray: boolean
}

export const SOUND_DEFAULTS: Required<Omit<SoundConfig, 'src'>> = { volume: 0.5, spray: true }

export const resolveSound = (s: boolean | SoundConfig | undefined): Resolved | null => {
  if (!s) return null
  const o = s === true ? {} : s
  const src = o.src == null ? [] : Array.isArray(o.src) ? o.src : [o.src]
  return { volume: o.volume ?? SOUND_DEFAULTS.volume, spray: o.spray ?? SOUND_DEFAULTS.spray, src }
}

export interface PlayOptions {
  /** -1 … 1 per cannon (screen position). */
  pans: number[]
  burst: number
  stream: number
  streamDuration: number
  master: number
}

const toBuffer = (data: Float32Array) => {
  const b = new AudioBuffer({ length: data.length, sampleRate: SR, numberOfChannels: 1 })
  b.copyToChannel(data as Float32Array<ArrayBuffer>, 0)
  return b
}

export class Sound {
  private ctx?: AudioContext
  private pops?: AudioBuffer[]
  private spray?: AudioBuffer
  private samples = new Map<string, Promise<AudioBuffer | null>>()
  private decoded = new Map<string, AudioBuffer | null>()

  /**
   * Create / resume the AudioContext. Must run synchronously inside the click
   * that fires, or autoplay rules keep it muted. Does nothing before the user
   * has interacted with the page (no console warnings on auto-fire).
   */
  unlock() {
    if (typeof AudioContext === 'undefined') return
    const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation
    if (!this.ctx && ua && !ua.hasBeenActive) return
    this.ctx ??= new AudioContext({ latencyHint: 'interactive' })
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {})
  }

  /** Synthesise built-ins / fetch + decode samples. Never needs an AudioContext. */
  async load(sound: boolean | SoundConfig | undefined) {
    const s = resolveSound(sound)
    if (!s || typeof AudioBuffer === 'undefined') return
    if (s.src.length) {
      await Promise.all(s.src.map((url) => this.sample(url)))
      return
    }
    this.builtins()
  }

  private builtins() {
    this.pops ??= Array.from({ length: POP_VARIANTS }, (_, i) => toBuffer(synthPop(SR, 101 + i * 7919)))
  }

  private sample(url: string) {
    let p = this.samples.get(url)
    if (!p) {
      const decoder = this.ctx ?? (typeof OfflineAudioContext !== 'undefined' ? new OfflineAudioContext(1, 1, SR) : undefined)
      p = fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${r.status} ${url}`))))
        .then((b) => decoder!.decodeAudioData(b))
        .catch((e) => (console.warn('[react-confetti-cannon] sound', e), null))
        .then((b) => (this.decoded.set(url, b), b))
      this.samples.set(url, p)
    }
    return p
  }

  play(sound: boolean | SoundConfig | undefined, o: PlayOptions) {
    const s = resolveSound(sound)
    const ctx = this.ctx
    if (!s || !ctx || ctx.state === 'closed') return
    // Bigger bursts are a bit louder; several cannons share the loudness.
    const n = o.pans.length
    const gain = (s.volume * o.master * Math.min(1.2, Math.sqrt(Math.max(o.burst, 20) / 100))) / Math.sqrt(Math.max(1, n))
    if (gain <= 0) return
    const custom = s.src.map((u) => this.decoded.get(u)).filter((b): b is AudioBuffer => !!b)
    if (!custom.length) this.builtins()
    const t0 = ctx.currentTime + 0.01
    for (let i = 0; i < n; i++) {
      const pool = custom.length ? custom : this.pops!
      const buffer = pool[Math.floor(Math.random() * pool.length)]
      const rate = custom.length ? 0.96 + Math.random() * 0.08 : 0.86 + Math.random() * 0.28
      // Several cannons go off as a quick flam rather than one stacked click
      // (longer samples spread wider, so copies don't phase into a flanger).
      const spread = custom.length ? Math.min(0.12, buffer.duration * 0.1) : 0.035
      this.voice(buffer, rate, gain, o.pans[i], t0 + (n > 1 ? Math.random() * spread : 0))
    }
    if (o.stream > 0 && s.spray && !custom.length) {
      this.spray ??= toBuffer(synthSpray(SR, 4242))
      const g = gain * Math.sqrt(Math.max(1, n)) * 0.45
      const end = t0 + o.streamDuration
      const v = this.voice(this.spray, 0.95 + Math.random() * 0.1, 0, o.pans.reduce((a, b) => a + b, 0) / n, t0 + 0.05, true)
      v.gain.setValueAtTime(0, t0 + 0.05)
      v.gain.linearRampToValueAtTime(g, t0 + 0.2)
      v.gain.setValueAtTime(g, Math.max(t0 + 0.2, end - 0.4))
      v.gain.linearRampToValueAtTime(0, end + 0.3)
      v.src.stop(end + 0.35)
    }
  }

  private voice(buffer: AudioBuffer, rate: number, gain: number, pan: number, at: number, loop = false) {
    const ctx = this.ctx!
    const src = new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate, loop })
    const g = new GainNode(ctx, { gain })
    const p = new StereoPannerNode(ctx, { pan: Math.max(-1, Math.min(1, pan)) })
    src.connect(g).connect(p).connect(ctx.destination)
    src.onended = () => p.disconnect()
    src.start(at, loop ? Math.random() * buffer.duration : 0)
    return { src, gain: g.gain }
  }
}
