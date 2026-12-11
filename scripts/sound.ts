// Render the synthesised sounds to WAV + a spectrogram PNG, no browser needed.
//   pnpm sound            → /tmp/rcc-sound/pop-0..3.wav, spray.wav, spectrogram.png
import { mkdirSync, writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { synthPop, synthSpray } from '../src/core/sound'

const SR = 48000
const OUT = '/tmp/rcc-sound'
mkdirSync(OUT, { recursive: true })

const wav = (data: Float32Array) => {
  const b = Buffer.alloc(44 + data.length * 2)
  b.write('RIFF', 0)
  b.writeUInt32LE(36 + data.length * 2, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(SR, 24)
  b.writeUInt32LE(SR * 2, 28)
  b.writeUInt16LE(2, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(data.length * 2, 40)
  for (let i = 0; i < data.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, data[i])) * 32767), 44 + i * 2)
  return b
}

const clips: [string, Float32Array][] = [
  ...[0, 1, 2, 3].map((i) => [`pop-${i}`, synthPop(SR, 101 + i * 7919)] as [string, Float32Array]),
  ['spray', synthSpray(SR, 4242)],
]

for (const [name, d] of clips) {
  writeFileSync(`${OUT}/${name}.wav`, wav(d))
  let peak = 0
  let sum = 0
  let bad = 0
  for (const v of d) {
    if (!Number.isFinite(v)) bad++
    peak = Math.max(peak, Math.abs(v))
    sum += v * v
  }
  // RMS envelope in 30 ms steps, as a bar line.
  const step = Math.round(SR * 0.03)
  const bars = ' ▁▂▃▄▅▆▇█'
  let env = ''
  for (let i = 0; i < d.length; i += step) {
    let s = 0
    for (let j = i; j < Math.min(d.length, i + step); j++) s += d[j] * d[j]
    const db = 10 * Math.log10(s / step + 1e-12)
    env += bars[Math.max(0, Math.min(8, Math.round((db + 54) / 6)))]
  }
  console.log(`${name.padEnd(6)} ${(d.length / SR).toFixed(2)}s peak ${peak.toFixed(2)} rms ${Math.sqrt(sum / d.length).toFixed(3)}${bad ? ` NaN×${bad}` : ''}  ${env}`)
}

// Spectrogram: one row per clip, 0–12 kHz (log-ish colour), 1024-pt FFT, 4 ms hop.
const N = 1024
const HOP = Math.round(SR * 0.004)
const FMAX = 12000
const H = 160
const PAD = 6
const cols = Math.max(...clips.map(([, d]) => Math.ceil(d.length / HOP)))
const W = cols
const IH = clips.length * (H + PAD)
const img = new Uint8Array(W * IH * 3).fill(12)

const fft = (re: Float64Array, im: Float64Array) => {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      ;[re[i], re[j]] = [re[j], re[i]]
      ;[im[i], im[j]] = [im[j], im[i]]
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(a * k)
        const wi = Math.sin(a * k)
        const xr = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi
        const xi = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr
        re[i + k + len / 2] = re[i + k] - xr
        im[i + k + len / 2] = im[i + k] - xi
        re[i + k] += xr
        im[i + k] += xi
      }
    }
  }
}

clips.forEach(([, d], row) => {
  const re = new Float64Array(N)
  const im = new Float64Array(N)
  for (let c = 0; c * HOP < d.length; c++) {
    for (let i = 0; i < N; i++) {
      const s = c * HOP + i - N / 2
      re[i] = (s >= 0 && s < d.length ? d[s] : 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N))
      im[i] = 0
    }
    fft(re, im)
    for (let y = 0; y < H; y++) {
      const f = ((H - 1 - y) / (H - 1)) * FMAX
      const k = Math.round((f / SR) * N)
      const db = 10 * Math.log10(re[k] * re[k] + im[k] * im[k] + 1e-12)
      const v = Math.max(0, Math.min(1, (db + 20) / 60))
      const o = ((row * (H + PAD) + y) * W + c) * 3
      img[o] = 255 * Math.min(1, v * 1.6)
      img[o + 1] = 255 * Math.max(0, v * 1.6 - 0.6)
      img[o + 2] = 255 * Math.max(0, v - 0.75) * 4
    }
  }
})

const raw = Buffer.alloc((W * 3 + 1) * IH)
for (let y = 0; y < IH; y++) Buffer.from(img.buffer, y * W * 3, W * 3).copy(raw, y * (W * 3 + 1) + 1)
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc = (b: Buffer) => {
  let c = 0xffffffff
  for (const v of b) c = crcTable[(c ^ v) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const chunk = (type: string, data: Buffer) => {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const c = Buffer.alloc(4)
  c.writeUInt32BE(crc(td))
  return Buffer.concat([len, td, c])
}
const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(W, 0)
ihdr.writeUInt32BE(IH, 4)
ihdr[8] = 8
ihdr[9] = 2
writeFileSync(
  `${OUT}/spectrogram.png`,
  Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]),
)
console.log(`→ ${OUT}/*.wav, spectrogram.png (rows: ${clips.map(([n]) => n).join(', ')}; 0–12 kHz, 4 ms/px)`)
