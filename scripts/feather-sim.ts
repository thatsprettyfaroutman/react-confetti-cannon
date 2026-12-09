// Headless feather test: node-only, prints flight metrics per feather.
// Run: pnpm sim  (bundles with esbuild, no DOM needed)
import { initFeather, stepFeather, type FeatherMeta, type FeatherParams } from '../src/core/feather'
import * as P from '../src/core/pool'

const VH = 1000
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')).map(([k, v]) => [k, Number(v)]))
const fp: FeatherParams = {
  fall: args.fall ?? 0.12,
  glide: args.glide ?? 4,
  quill: args.quill ?? 0.15,
  spiral: args.spiral ?? 1,
  air: args.air ?? 0.04,
  jet: args.jet ?? 0.2,
  swing: args.swing ?? 1,
}
const metas: Record<string, FeatherMeta> = {
  lopsided: { cx: -0.1, cy: -0.1, suu: 0.04, svv: 0.05, bx: 0.47, by: 0.48, tx: 0.0, ty: -0.48 },
  symmetric: { cx: 0, cy: -0.05, suu: 0.03, svv: 0.05, bx: 0, by: 0.48, tx: 0, ty: -0.48 },
}
const N = args.n ?? 6
const power = args.power ?? 4
const angle = ((args.angle ?? 20) * Math.PI) / 180
const T = args.t ?? 8
const dt = 1 / 60

for (const [name, meta] of Object.entries(metas)) {
  console.log(`\n== ${name}  ${JSON.stringify(fp)} power=${power}`)
  console.log('   apex(vh)  t_apex  fall(vh/s)  sway(px)  swings  |ω|avg  broadside%  maxStep  nan')
  for (let k = 0; k < N; k++) {
    const d = new Float32Array(P.STRIDE)
    const speed = power * VH * (1 - Math.random() * 0.5)
    d[P.X] = 500
    d[P.Y] = VH
    d[P.VX] = Math.sin(angle) * speed
    d[P.VY] = -Math.cos(angle) * speed
    d[P.SIZE] = 24
    d[P.GRAV] = 0.8 * VH
    initFeather(d, 0, meta, fp, VH, 13, 24)
    let apex = VH, tApex = 0, swings = 0, lastSign = 0, wSum = 0, broad = 0, samples = 0
    let xMin = Infinity, xMax = -Infinity, y3 = 0, maxStep = 0, nan = false
    for (let t = 0; t < T; t += dt) {
      const px = d[P.X], py = d[P.Y]
      stepFeather(d, 0, dt, t)
      maxStep = Math.max(maxStep, Math.hypot(d[P.X] - px, d[P.Y] - py))
      if (!Number.isFinite(d[P.X] + d[P.Y] + d[P.QW] + d[P.WX])) { nan = true; break }
      if (d[P.Y] < apex) { apex = d[P.Y]; tApex = t }
      if (t >= 3) {
        if (y3 === 0) y3 = d[P.Y]
        xMin = Math.min(xMin, d[P.X]); xMax = Math.max(xMax, d[P.X])
        const s = Math.sign(d[P.VX])
        if (s && lastSign && s !== lastSign) swings++
        if (s) lastSign = s
        wSum += Math.hypot(d[P.WX], d[P.WY], d[P.WZ])
        const qx = d[P.QX], qy = d[P.QY], qz = d[P.QZ], qw = d[P.QW]
        const ny = 2 * (qy * qz - qw * qx)
        if (Math.abs(ny) > 0.7) broad++
        samples++
      }
    }
    const fall = (d[P.Y] - y3) / (T - 3) / VH
    console.log(
      `   ${((VH - apex) / VH).toFixed(2).padStart(8)}  ${tApex.toFixed(2).padStart(6)}  ${fall.toFixed(3).padStart(10)}  ${(xMax - xMin).toFixed(0).padStart(8)}  ${String(swings).padStart(6)}  ${(wSum / samples).toFixed(1).padStart(6)}  ${((broad / samples) * 100).toFixed(0).padStart(10)}  ${maxStep.toFixed(0).padStart(7)}  ${nan}`,
    )
  }
}
