// Stroboscopic "photo" of simulated feathers -> PNG. Node only.
// pnpm strobe ds=0.3 out=/tmp/feathers.png
import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'
import { initFeather, stepFeather, type FeatherMeta, type FeatherParams } from '../src/core/feather'
import * as P from '../src/core/pool'

const baseArgs: Record<string, string> = Object.fromEntries(process.argv.slice(2).map((a) => { const i = a.indexOf('='); return [a.slice(0, i), a.slice(i + 1)] }))
const panels = (baseArgs.panels ?? '').split(';').filter(Boolean)
const cols = panels.length > 1 ? 2 : 1
const rows = Math.ceil(Math.max(1, panels.length) / cols)
const VH = 1000
const Wd = 1600
const Hd = 1000
const SCALE = panels.length > 1 ? 0.5 : 1
const OW = Wd * SCALE * cols
const OH = Hd * SCALE * rows
let args = baseArgs
const num = (k: string, d: number) => (args[k] !== undefined ? Number(args[k]) : d)
const img = new Uint8Array(OW * OH * 3).fill(18)
let ox = 0
let oy = 0
const plot = (x: number, y: number, r: number, g: number, b: number) => {
  x = (x * SCALE + ox) | 0
  y = (y * SCALE + oy) | 0
  if (x < ox || y < oy || x >= ox + Wd * SCALE || y >= oy + Hd * SCALE) return
  const i = (y * OW + x) * 3
  img[i] = r
  img[i + 1] = g
  img[i + 2] = b
}
const line = (x0: number, y0: number, x1: number, y1: number, c: number[]) => {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)))
  for (let s = 0; s <= steps; s++) plot(x0 + ((x1 - x0) * s) / steps, y0 + ((y1 - y0) * s) / steps, c[0], c[1], c[2])
}
const panelList = panels.length ? panels : ['']
panelList.forEach((panel, pi) => {
args = { ...baseArgs, ...Object.fromEntries(panel.split(',').filter(Boolean).map((a) => a.split('='))) }
ox = (pi % cols) * Wd * SCALE
oy = Math.floor(pi / cols) * Hd * SCALE
const fp: FeatherParams = {
  fall: num('fall', 0.15),
  glide: num('glide', 3),
  swing: num('swing', 3.5),
  lift: num('lift', 1),
  soften: num('soften', 1),
  curl: num('curl', 0.2),
  weight: num('weight', 1),
  roll: num('roll', 0.5),
  air: num('air', 0.04),
  jet: num('jet', 0.2),
}
const meta: FeatherMeta =
  args.shape === 'sym'
    ? { cx: 0, cy: -0.05, suu: 0.03, svv: 0.05, bx: 0, by: 0.48, tx: 0, ty: -0.48 }
    : { cx: -0.1, cy: -0.1, suu: 0.04, svv: 0.05, bx: 0.47, by: 0.48, tx: 0.0, ty: -0.48 }
const n = num('n', 5)
const T = num('t', 9)
const power = num('power', 3)
const size = num('size', 26)

const colors = [
  [255, 212, 59],
  [131, 131, 210],
  [64, 184, 76],
  [238, 41, 92],
  [102, 190, 236],
  [255, 255, 255],
]
// 1 s grid lines
for (let y = 0; y < Hd; y += 100) for (let x = 0; x < Wd; x += 2) plot(x, y, 40, 40, 40)
for (let y = 0; y < Hd; y += 2) plot(0, y, 90, 90, 90)

for (let k = 0; k < n; k++) {
  const d = new Float32Array(P.STRIDE)
  const ang = ((num('angle', 0) + (k - (n - 1) / 2) * num('fan', 12)) * Math.PI) / 180
  const speed = power * VH * (1 - Math.random() * 0.5)
  d[P.X] = Wd / 2
  d[P.Y] = Hd
  d[P.VX] = Math.sin(ang) * speed
  d[P.VY] = -Math.cos(ang) * speed
  d[P.SIZE] = size
  d[P.GRAV] = num('g', 0.8) * VH
  const qw = size * 0.55
  const qh = size
  initFeather(d, 0, meta, fp, VH, qw, qh)
  const c = colors[k % colors.length]
  const dt = 1 / 60
  let f = 0
  for (let t = 0; t < T; t += dt, f++) {
    stepFeather(d, 0, dt, t)
    plot(d[P.X], d[P.Y], c[0] * 0.5, c[1] * 0.5, c[2] * 0.5)
    if (f % 6 === 0) {
      // shaft (tip -> quill) at angle TH, centred on the particle; vane width across it
      const th = d[P.TH]
      const L = d[P.SIZE] / 2
      const cx = Math.cos(th) * L, cy = Math.sin(th) * L
      line(d[P.X] - cx, d[P.Y] - cy, d[P.X] + cx, d[P.Y] + cy, c)
      plot(d[P.X] + cx, d[P.Y] + cy, 255, 255, 255)
      const wv = 5 * Math.abs(Math.cos(d[P.ROLL]))
      line(d[P.X] + Math.sin(th) * wv, d[P.Y] - Math.cos(th) * wv, d[P.X] - Math.sin(th) * wv, d[P.Y] + Math.cos(th) * wv, c.map((v) => v * 0.6))
    }
  }
}

})

// PNG encode
const raw = Buffer.alloc((OW * 3 + 1) * OH)
for (let y = 0; y < OH; y++) {
  raw[y * (OW * 3 + 1)] = 0
  Buffer.from(img.buffer, y * OW * 3, OW * 3).copy(raw, y * (OW * 3 + 1) + 1)
}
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
ihdr.writeUInt32BE(OW, 0)
ihdr.writeUInt32BE(OH, 4)
ihdr[8] = 8
ihdr[9] = 2
const out = args.out ?? '/tmp/feathers.png'
writeFileSync(
  out,
  Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]),
)
console.log('wrote', out)
