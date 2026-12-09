// Headless feather test: node-only, prints flight metrics per feather.
// Run: pnpm sim [fall=…] [glide=…] [swing=…] [soften=…] [weight=…] [air=…] [jet=…] [n=…] [power=…]
import { initFeather, stepFeather, type FeatherMeta, type FeatherParams } from '../src/core/feather'
import * as P from '../src/core/pool'

const VH = 1000
const args: Record<string, number> = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const i = a.indexOf('=')
    return [a.slice(0, i), Number(a.slice(i + 1))]
  }),
)
const num = (k: string, d: number) => args[k] ?? d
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
const meta: FeatherMeta = { cx: -0.1, cy: -0.1, suu: 0.04, svv: 0.05, bx: 0.47, by: 0.48, tx: 0.0, ty: -0.48 }
const N = num('n', 6)
const power = num('power', 3.5)
const T = num('t', 9)
const dt = 1 / 60

console.log(JSON.stringify(fp))
console.log(' apex(vh)  fall(vh/s)  sway(px)  period(s)  |ω|avg  |ω|max  tilt°avg  nan')
for (let k = 0; k < N; k++) {
  const d = new Float32Array(P.STRIDE)
  const speed = power * VH * (1 - Math.random() * 0.5)
  const ang = ((k - (N - 1) / 2) * 10 * Math.PI) / 180
  d[P.X] = 800
  d[P.Y] = VH
  d[P.VX] = Math.sin(ang) * speed
  d[P.VY] = -Math.cos(ang) * speed
  d[P.SIZE] = 26
  initFeather(d, 0, meta, fp, VH, 14, 26)
  let apex = VH, y3 = 0, xMin = Infinity, xMax = -Infinity, flips = 0, lastSign = 0
  let wSum = 0, wMax = 0, tilt = 0, samples = 0, nan = false
  for (let t = 0; t < T; t += dt) {
    stepFeather(d, 0, dt, t)
    if (!Number.isFinite(d[P.X] + d[P.Y] + d[P.TH])) { nan = true; break }
    apex = Math.min(apex, d[P.Y])
    if (t >= 3) {
      if (!y3) y3 = d[P.Y]
      xMin = Math.min(xMin, d[P.X]); xMax = Math.max(xMax, d[P.X])
      const sgn = Math.sign(d[P.VX])
      if (sgn && lastSign && sgn !== lastSign) flips++
      if (sgn) lastSign = sgn
      const w = Math.abs(d[P.OM])
      wSum += w; wMax = Math.max(wMax, w)
      // shaft tilt from horizontal, 0–90°
      const th = ((d[P.TH] % Math.PI) + Math.PI) % Math.PI
      tilt += (Math.min(th, Math.PI - th) * 180) / Math.PI
      samples++
    }
  }
  const fall = (d[P.Y] - y3) / (T - 3) / VH
  const period = flips > 1 ? (2 * (T - 3)) / flips : NaN
  console.log(
    `${((VH - apex) / VH).toFixed(2).padStart(8)}  ${fall.toFixed(3).padStart(10)}  ${(xMax - xMin).toFixed(0).padStart(8)}  ${period.toFixed(2).padStart(9)}  ${(wSum / samples).toFixed(1).padStart(6)}  ${wMax.toFixed(1).padStart(6)}  ${(tilt / samples).toFixed(0).padStart(8)}  ${nan}`,
  )
}
