/**
 * Feather physics: the 2D falling-leaf model of Andersen, Pesavento & Wang
 * (JFM 2005, "Unsteady aerodynamics of fluttering and tumbling plates"),
 * in the screen plane, with the feather's shaft as the plate chord.
 *
 * Because motion and rotation share the screen plane, a feather always banks
 * into its swing. On top, a purely visual roll around the shaft shows the vane
 * at varying angles (and drives the shading). Pure maths, no DOM, testable in Node.
 *
 * Internally the maths uses the paper's frame (y up, angles counter-clockwise);
 * the particle buffer stores screen space (y down, angles clockwise).
 *
 * Body frame: u = velocity along the chord, v = velocity through the plate.
 *   (m + m11) u̇ = (m + m22) v ω − ρΓv − m g sinθ − F_u
 *   (m + m22) v̇ = −(m + m11) u ω + ρΓu − m g cosθ − F_v
 *   (I + Iₐ) ω̇ = (m11 − m22) u v − τ
 *   Γ = −½ C_T l uv/|V| + ½ C_R l² ω           (translational + rotational lift)
 *   F = ½ ρ l [A − B (u² − v²)/|V|²] |V| (u, v) (drag, much higher through the plate)
 *   τ = π ρ l⁴ (μ₁ + μ₂|ω|) ω                     (rotational damping)
 * plus a righting moment from the vane's curvature (feathers are bowl-shaped),
 * which turns the chaotic plate into the pendulum-like rocking of a feather.
 */
import * as P from './pool'

export interface FeatherMeta {
  /** Vane area centroid, quad coords -0.5…0.5. */
  cx: number
  cy: number
  /** Second moments of the vane area about its centroid, quad units². */
  suu: number
  svv: number
  /** Quill end and feather tip, quad coords. */
  bx: number
  by: number
  tx: number
  ty: number
}

export interface FeatherParams {
  /** Fall speed lying flat, viewport-heights/s. */
  fall: number
  /** Drag through the plate ÷ drag along it: higher = longer swings. */
  glide: number
  /** Swing size: aerodynamic length as a multiple of the drawn feather. Wider, slower swings. */
  swing: number
  /** Lift scale: how much each swing swoops up at the end. */
  lift: number
  /** Rotational damping scale: higher = softer, rounder rocking. */
  soften: number
  /** Vane curvature: rights the feather like a shallow bowl, so it rocks instead of diving edge-on. */
  curl: number
  /** Mass ratio scale: higher = heavier, more momentum, can start tumbling. */
  weight: number
  /** How much the vane turns around the shaft (visual only), 0–1. */
  roll: number
  /** Random air movement, viewport-heights/s. */
  air: number
  /** How long the cannon's air blast carries feathers, seconds. */
  jet: number
}

const A_PLUS_B = 2.4 // A + B from the paper (1.4 + 1.0): drag coefficient through the plate
const C_T = 1.2
const C_R = Math.PI
const MU = 0.04 // the paper's 0.2, softened: feathers are fluffy
const MASS_RATIO = 0.25
const M22 = Math.PI / 4 // added mass through the plate, × ρ l²
const IA = Math.PI / 128 // added rotational inertia, × ρ l⁴
const SUBSTEP = 1 / 240

// light from upper left, slightly in front (screen space, z into the screen)
const LX = -0.42
const LY = -0.78
const LZ = -0.46

export const SHADE_LEVELS = 6
const AMBIENT = 0.3
const SHADE_MIN = 0.55
const SHADE_RANGE = 0.7
/** Brightness multiplier baked into shade level k. */
export const shadeFactor = (k: number) => SHADE_MIN + (SHADE_RANGE * k) / (SHADE_LEVELS - 1)

const rand = (a: number, b: number) => a + Math.random() * (b - a)

/**
 * Initialise the feather fields of the particle at offset `o`.
 * X/Y/VX/VY/SIZE must already be set (screen space). `quadW/H` = sprite quad size in px.
 */
export function initFeather(
  d: Float32Array,
  o: number,
  meta: FeatherMeta,
  fp: FeatherParams,
  vh: number,
  quadW: number,
  quadH: number,
  random = true,
) {
  const vx = d[o + P.VX]
  const vy = d[o + P.VY]

  // Chord = shaft length (× swing); the sprite's own shaft direction, so we can rotate it onto θ.
  const sx = (meta.bx - meta.tx) * quadW
  const sy = (meta.by - meta.ty) * quadH
  const chord = Math.max(4, Math.hypot(sx, sy) * Math.max(0.2, fp.swing))
  d[o + P.CHORD] = chord
  d[o + P.ALPHA] = Math.atan2(sy, sx)
  // Draw pivot: middle of the shaft (the model's plate is symmetric about it).
  d[o + P.MQX] = (meta.bx + meta.tx) / 2
  d[o + P.MQY] = (meta.by + meta.ty) / 2

  // Mass ratio and gravity chosen so the broadside fall speed is `fall`:
  //   m g = ½ ρ l (A + B) v²  →  g = (A + B) v² / (2 M l)
  const M = MASS_RATIO * Math.max(0.05, fp.weight) * (random ? rand(0.85, 1.15) : 1)
  const vt = Math.max(0.005, fp.fall) * vh
  d[o + P.MR] = M
  d[o + P.GF] = (A_PLUS_B * vt * vt) / (2 * M * chord)

  // A − B (along the plate) = (A + B) / glide
  const along = A_PLUS_B / Math.max(1.01, fp.glide)
  d[o + P.KA] = (A_PLUS_B + along) / 2
  d[o + P.KB] = (A_PLUS_B - along) / 2
  d[o + P.KT] = C_T * fp.lift
  d[o + P.KR] = C_R * fp.lift
  d[o + P.MU] = MU * Math.max(0.05, fp.soften)
  d[o + P.CURL] = Math.max(0, fp.curl)

  // Launch roughly flat (the blast pushes the vane): edge-on launches spin up
  // into tumbling glides that sweep across the screen.
  d[o + P.TH] = (random && Math.random() < 0.5 ? Math.PI : 0) + (random ? rand(-0.35, 0.35) : 0)
  d[o + P.OM] = random ? rand(-0.5, 0.5) : 0
  d[o + P.ROLL] = (random ? Math.sign(Math.random() - 0.5) * rand(0.3, 1) : 0.6) * Math.max(0, fp.roll) * 0.8
  d[o + P.RPH] = random ? Math.random() * Math.PI * 2 : 0

  d[o + P.JX] = vx
  d[o + P.JY] = vy
  d[o + P.JT] = Math.max(0.001, fp.jet) * (random ? rand(0.7, 1.3) : 1)
  d[o + P.AIR] = fp.air * vh * (random ? rand(0.5, 1) : 0)
  d[o + P.APH] = random ? Math.random() * 100 : 0
}

/** Advance one feather by dt (sub-stepped). `age` is its age at the start of the step. */
export function stepFeather(d: Float32Array, o: number, dt: number, age: number) {
  const l = d[o + P.CHORD]
  const M = d[o + P.MR]
  const g = d[o + P.GF]
  const A = d[o + P.KA], B = d[o + P.KB]
  const ct = d[o + P.KT], cr = d[o + P.KR]
  const mu = d[o + P.MU]
  const curl = d[o + P.CURL]
  const jx = d[o + P.JX], jy = -d[o + P.JY], jt = d[o + P.JT]
  const air = d[o + P.AIR], aph = d[o + P.APH]

  // Per ρ = 1: masses scale with l², inertias with l⁴.
  const l2 = l * l
  const m = M * l2
  const mu_ = m // m + m11, with m11 ≈ 0 for a thin plate
  const mv = m + M22 * l2
  const Ir = (m * l2) / 12 + IA * l2 * l2
  // The paper's damping is non-dimensional; its timescale is √(l/g).
  const rotDamp = Math.PI * l2 * l2 * mu
  const omega0 = Math.sqrt(g / l)

  // Paper frame: y up, θ counter-clockwise.
  let x = d[o + P.X], y = -d[o + P.Y]
  let vx = d[o + P.VX], vy = -d[o + P.VY]
  let th = -d[o + P.TH], om = -d[o + P.OM]

  let t = age
  let left = dt
  while (left > 1e-6) {
    // Air: the cannon jet (fading) plus slow turbulence.
    const jet = Math.exp(-t / jt)
    const ax = jx * jet + air * Math.sin(1.3 * t + aph)
    const ay = jy * jet + air * 0.6 * Math.sin(0.9 * t + 2 * aph + 1)
    const rx = vx - ax
    const ry = vy - ay
    const sp = Math.sqrt(rx * rx + ry * ry)
    // Smaller steps while moving fast relative to the feather's size (launch).
    const h = Math.min(left, SUBSTEP, (0.25 * l) / (sp + 1e-3))

    const c = Math.cos(th)
    const s = Math.sin(th)
    let u = rx * c + ry * s
    let v = -rx * s + ry * c
    const V = sp + 1e-9
    const gam = -0.5 * ct * l * ((u * v) / V) + 0.5 * cr * l2 * om
    const D = 0.5 * l * (A - (B * (u * u - v * v)) / (V * V)) * V

    // Everything except drag explicitly, drag implicitly (stable at launch speed).
    const fu = mv * v * om - gam * v - m * g * s
    const fv = -mu_ * u * om + gam * u - m * g * c
    u = (u + (h * fu) / mu_) / (1 + (h * D) / mu_)
    v = (v + (h * fv) / mv) / (1 + (h * D) / mv)
    // Curved vane: the air pushes on a point above the centre of mass, so it
    // rights itself toward flat (either way up), like a pendulum.
    const right = -curl * m * g * l * 0.5 * Math.sin(2 * th)
    om = (om + (h * (-(M22 * l2) * u * v + right)) / Ir) / (1 + (h * rotDamp * (omega0 + Math.abs(om))) / Ir)
    th += om * h

    // Back to lab frame with the new angle.
    const c2 = Math.cos(th)
    const s2 = Math.sin(th)
    vx = ax + u * c2 - v * s2
    vy = ay + u * s2 + v * c2
    x += vx * h
    y += vy * h
    t += h
    left -= h
  }

  d[o + P.X] = x
  d[o + P.Y] = -y
  d[o + P.VX] = vx
  d[o + P.VY] = -vy
  d[o + P.TH] = -th
  d[o + P.OM] = -om
}

/**
 * Screen transform + shade level for drawing. Writes [a, b, c, d, e, f, level]
 * into `out` (device px), for drawImage(…, -0.5, -0.5, 1, 1).
 */
export function featherTransform(d: Float32Array, o: number, qw: number, qh: number, age: number, dpr: number, out: Float32Array) {
  const th = d[o + P.TH]
  const al = d[o + P.ALPHA]
  // Visual roll around the shaft: a resting tilt, a slow wobble, and a lean into the rotation.
  const roll = d[o + P.ROLL]
  const phi = roll + Math.abs(roll) * 0.35 * Math.sin(1.7 * age + d[o + P.RPH]) - 0.06 * d[o + P.OM]
  const cp = Math.cos(phi)
  const ct = Math.cos(th), st = Math.sin(th)
  const ca = Math.cos(al), sa = Math.sin(al)
  // R(θ) · diag(1, cos φ) · R(−α) · diag(qw, qh): rotate the sprite's shaft onto x,
  // squash the vane width by the roll, then rotate the shaft to θ.
  const a = qw * (ct * ca + st * cp * sa) * dpr
  const b = qw * (st * ca - ct * cp * sa) * dpr
  const c = qh * (ct * sa - st * cp * ca) * dpr
  const e = qh * (st * sa + ct * cp * ca) * dpr
  const mx = d[o + P.MQX]
  const my = d[o + P.MQY]
  out[0] = a
  out[1] = b
  out[2] = c
  out[3] = e
  out[4] = d[o + P.X] * dpr - (mx * a + my * c)
  out[5] = d[o + P.Y] * dpr - (mx * b + my * e)
  // Normal of the visible side: toward the camera (-z), tipped across the shaft by the roll.
  const sg = cp >= 0 ? 1 : -1
  const sp = Math.sin(phi)
  const nx = sg * sp * -st
  const ny = sg * sp * ct
  const nz = -sg * cp
  const diffuse = Math.max(0, nx * LX + ny * LY + nz * LZ)
  out[6] = Math.round((AMBIENT + (1 - AMBIENT) * diffuse) * (SHADE_LEVELS - 1))
}
