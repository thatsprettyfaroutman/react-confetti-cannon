import type { ConfettiConfig } from './types'

/**
 * Sound on fire: a built-in champagne cork (`sound: true`), or your own
 * samples by URL (`sound: '/bawk.mp3'`, an array, or `{ src, volume }`).
 * Samples are fetched and decoded ahead of time and never need an
 * AudioContext until the first click, so autoplay rules stay happy.
 */

const BUILTIN = 'builtin:cork'

interface Resolved {
  volume: number
  /** URLs, or [BUILTIN]. */
  src: string[]
}

export const SOUND_DEFAULTS = { volume: 0.5 }

const list = (src: string | string[] | undefined) => (src == null ? [] : Array.isArray(src) ? src : [src])

export const resolveSound = (s: ConfettiConfig['sound']): Resolved | null => {
  if (!s) return null
  if (s === true) return { volume: SOUND_DEFAULTS.volume, src: [BUILTIN] }
  if (typeof s === 'string' || Array.isArray(s)) return { volume: SOUND_DEFAULTS.volume, src: list(s) }
  const src = list(s.src)
  return { volume: s.volume ?? SOUND_DEFAULTS.volume, src: src.length ? src : [BUILTIN] }
}

export interface PlayOptions {
  /** -1 … 1 per cannon (screen position); the sound is panned to their average. */
  pans: number[]
  burst: number
  master: number
}

const base64ToBuffer = (b64: string) => {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out.buffer
}

export class Sound {
  private ctx?: AudioContext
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

  /** Fetch + decode the samples a config uses. Never needs an AudioContext. */
  async load(sound: ConfettiConfig['sound']) {
    const s = resolveSound(sound)
    if (!s || typeof AudioBuffer === 'undefined') return
    await Promise.all(s.src.map((url) => this.sample(url)))
  }

  private sample(url: string) {
    let p = this.samples.get(url)
    if (!p) {
      const decoder = this.ctx ?? (typeof OfflineAudioContext !== 'undefined' ? new OfflineAudioContext(1, 1, 48000) : undefined)
      const bytes: Promise<ArrayBuffer> =
        url === BUILTIN
          ? import('./cork').then((m) => base64ToBuffer(m.CORK_MP3)) // split out: only loads when used
          : fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${r.status} ${url}`))))
      p = bytes
        .then((b) => decoder!.decodeAudioData(b))
        .catch((e) => (console.warn('[react-confetti-cannon] sound', e), null))
        .then((b) => (this.decoded.set(url, b), b))
      this.samples.set(url, p)
    }
    return p
  }

  /** One sound per fire (not per cannon), panned to the middle of the cannons. */
  play(sound: ConfettiConfig['sound'], o: PlayOptions) {
    const s = resolveSound(sound)
    const ctx = this.ctx
    if (!s || !ctx || ctx.state === 'closed') return
    // Bigger bursts are a bit louder.
    const gain = s.volume * o.master * Math.min(1.2, Math.sqrt(Math.max(o.burst, 20) / 100))
    if (gain <= 0) return
    const pool = s.src.map((u) => this.decoded.get(u)).filter((b): b is AudioBuffer => !!b)
    if (!pool.length) return
    const buffer = pool[Math.floor(Math.random() * pool.length)]
    const pan = o.pans.length ? o.pans.reduce((a, b) => a + b, 0) / o.pans.length : 0
    const src = new AudioBufferSourceNode(ctx, { buffer, playbackRate: 0.96 + Math.random() * 0.08 })
    const g = new GainNode(ctx, { gain })
    const p = new StereoPannerNode(ctx, { pan: Math.max(-1, Math.min(1, pan)) })
    src.connect(g).connect(p).connect(ctx.destination)
    src.onended = () => p.disconnect()
    src.start(ctx.currentTime + 0.01)
  }
}
