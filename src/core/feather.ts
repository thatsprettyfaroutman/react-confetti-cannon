/**
 * Feather physics: a thin plate as a 3D rigid body with quasi-steady
 * aerodynamics. Pure maths on the particle buffer, no DOM, so it can be tested
 * in Node.
 *
 * Body frame: u = sprite x, w = sprite y, n = u × w (plate normal).
 * World: x right, y down, z into the screen; orthographic camera looking +z.
 *
 * What makes it look like a feather:
 * - drag through the plate is `glide`× stronger than along it, so a tilted
 *   feather slides sideways instead of dropping straight down
 * - the centre of pressure sits ahead of the middle when air flows along the
 *   plate (quarter-chord), which pitches it back broadside: the falling-leaf swing
 * - the quill is heavy, so the centre of mass is pulled toward the shaft; air
 *   pushing on the off-centre vane then rolls it into a spiral
 * - the cannon fires a jet of air that carries the feathers, then fades
 */
import * as P from './pool'

export interface FeatherMeta {
  /** Vane area centroid (centre of pressure), quad coords -0.5…0.5. */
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
  /** Broadside fall speed, viewport-heights/s. */
  fall: number
  /** Drag through the plate ÷ drag along it. */
  glide: number
  /** Share of the mass in the quill, 0–1. */
  quill: number
  /** Scales the sideways offset of the vane (lopsided vane → roll → spiral). */
  spiral: number
  /** Random air movement, viewport-heights/s. */
  air: number
  /** Cannon air-jet decay, seconds. */
  jet: number
  /** Rotational lift: how hard a pitching feather swoops. 1 = physical. */
  swing: number
}

const SUBSTEP = 1 / 240
const ADDED = 0.8 // added-mass ratio through the plate
const ADDED_K = ADDED / (1 + ADDED)
const LIN = 0.4 // small linear drag, keeps slow motion stable, 1/s
const LEAD = 0.2 // centre of pressure shift toward the leading edge, × chord
const ROT_DAMP = 0.5 // 1/s, baseline so a still feather doesn't spin forever
const SHAFT = 0.35 // shaft mass centre, fraction from quill end to tip

// light from upper left, slightly in front
const LX = -0.42
const LY = -0.78
const LZ = -0.46

// Pieces are drawn as seen from slightly above. Flat-falling feathers would
// otherwise be edge-on to the camera most of the time.
const PITCH = 0.5
const PITCH_C = Math.cos(PITCH)
const PITCH_S = Math.sin(PITCH)

export const SHADE_LEVELS = 6
const AMBIENT = 0.25
const SHADE_MIN = 0.55
const SHADE_RANGE = 0.7
/** Brightness multiplier baked into shade level k. */
export const shadeFactor = (k: number) => SHADE_MIN + (SHADE_RANGE * k) / (SHADE_LEVELS - 1)

const rand = (a: number, b: number) => a + Math.random() * (b - a)

/**
 * Initialise the feather fields of particle at offset `o`.
 * X/Y/VX/VY/SIZE/GRAV must already be set. `quadW/H` = sprite quad size in px.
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
  const g = d[o + P.GRAV]
  const vx = d[o + P.VX]
  const vy = d[o + P.VY]
  const speed = Math.hypot(vx, vy)
  const vz = random ? rand(-0.15, 0.15) * speed : 0
  d[o + P.VZ] = vz
  d[o + P.Z] = 0

  // Centre of mass: vane (centroid) mixed with the shaft (between quill and tip).
  const sx = meta.bx + (meta.tx - meta.bx) * SHAFT
  const sy = meta.by + (meta.ty - meta.by) * SHAFT
  const q = fp.quill
  const mx = meta.cx + (sx - meta.cx) * q
  const my = meta.cy + (sy - meta.cy) * q
  d[o + P.MQX] = mx
  d[o + P.MQY] = my

  // Lever arm COM → centre of pressure, in body px. Split along / across the shaft
  // so `spiral` can exaggerate or remove the lopsidedness.
  let rx = (meta.cx - mx) * quadW
  let ry = (meta.cy - my) * quadH
  let ax = (meta.tx - meta.bx) * quadW
  let ay = (meta.ty - meta.by) * quadH
  const al = Math.hypot(ax, ay) || 1
  ax /= al
  ay /= al
  const along = rx * ax + ry * ay
  const acrossX = rx - along * ax
  const acrossY = ry - along * ay
  rx = along * ax + acrossX * fp.spiral
  ry = along * ay + acrossY * fp.spiral
  d[o + P.RCX] = rx
  d[o + P.RCY] = ry

  // Inertia about the COM (per unit mass): vane spread + parallel axis, plus quill point mass.
  const W2 = quadW * quadW
  const H2 = quadH * quadH
  const floor = (0.04 * Math.max(quadW, quadH)) ** 2
  const iu = (1 - q) * (meta.svv + (meta.cy - my) ** 2) * H2 + q * (sy - my) ** 2 * H2
  const iv = (1 - q) * (meta.suu + (meta.cx - mx) ** 2) * W2 + q * (sx - mx) ** 2 * W2
  d[o + P.IU] = Math.max(floor, iu)
  d[o + P.IV] = Math.max(floor, iv)
  d[o + P.IN] = Math.max(floor, iu + iv)
  d[o + P.DIMW] = quadW
  d[o + P.DIMH] = quadH

  // Drag: broadside terminal speed = fall.
  const fall = Math.max(0.005, fp.fall) * vh
  const cn = g / (fall * fall)
  d[o + P.CN] = cn * (random ? rand(0.8, 1.25) : 1)
  d[o + P.CT] = cn / Math.max(1, fp.glide)

  // The cannon's air jet starts moving with the feather, then fades.
  d[o + P.JX] = vx
  d[o + P.JY] = vy
  d[o + P.JZ] = vz
  d[o + P.JT] = Math.max(0.001, fp.jet) * (random ? rand(0.7, 1.3) : 1)
  d[o + P.SWING] = fp.swing
  d[o + P.AIR] = fp.air * vh * (random ? rand(0.5, 1) : 0)
  d[o + P.APH] = random ? Math.random() * 100 : 0

  // Orientation: quill leading along the launch direction, random roll.
  const bodyX = (meta.bx - meta.tx) * quadW
  const bodyY = (meta.by - meta.ty) * quadH
  const bl = Math.hypot(bodyX, bodyY)
  const dx = bl > 1e-6 ? bodyX / bl : 0
  const dy = bl > 1e-6 ? bodyY / bl : 1
  const vl = Math.hypot(vx, vy, vz) || 1
  let [qw, qx, qy, qz] = fromTo(dx, dy, 0, vx / vl, vy / vl, vz / vl)
  if (random) {
    ;[qw, qx, qy, qz] = mul(axisAngle(vx / vl, vy / vl, vz / vl, Math.random() * Math.PI * 2), [qw, qx, qy, qz])
    const t = Math.random() * Math.PI * 2
    const z = rand(-1, 1)
    const r = Math.sqrt(1 - z * z)
    ;[qw, qx, qy, qz] = mul(axisAngle(r * Math.cos(t), r * Math.sin(t), z, rand(0, 0.35)), [qw, qx, qy, qz])
  }
  d[o + P.QW] = qw
  d[o + P.QX] = qx
  d[o + P.QY] = qy
  d[o + P.QZ] = qz
  d[o + P.WX] = random ? rand(-2, 2) : 0
  d[o + P.WY] = random ? rand(-2, 2) : 0
  d[o + P.WZ] = random ? rand(-2, 2) : 0
}

/** Advance one feather by dt (sub-stepped). `age` is its age at the start of the step. */
export function stepFeather(d: Float32Array, o: number, dt: number, age: number) {
  const steps = Math.max(1, Math.ceil(dt / SUBSTEP))
  const h = dt / steps

  let x = d[o + P.X], y = d[o + P.Y], z = d[o + P.Z]
  let vx = d[o + P.VX], vy = d[o + P.VY], vz = d[o + P.VZ]
  let qw = d[o + P.QW], qx = d[o + P.QX], qy = d[o + P.QY], qz = d[o + P.QZ]
  let wx = d[o + P.WX], wy = d[o + P.WY], wz = d[o + P.WZ]
  const g = d[o + P.GRAV]
  const iu = d[o + P.IU], iv = d[o + P.IV], inn = d[o + P.IN]
  const rcu = d[o + P.RCX], rcw = d[o + P.RCY]
  const W = d[o + P.DIMW], H = d[o + P.DIMH]
  const cn = d[o + P.CN], ct = d[o + P.CT]
  const jx = d[o + P.JX], jy = d[o + P.JY], jz = d[o + P.JZ], jt = d[o + P.JT]
  const air = d[o + P.AIR], aph = d[o + P.APH]
  const swing = d[o + P.SWING]

  for (let s = 0; s < steps; s++) {
    const t = age + s * h

    // Rotation matrix columns: u, w, n.
    const xx = qx * qx, yy = qy * qy, zz = qz * qz
    const xy = qx * qy, xz = qx * qz, yz = qy * qz
    const wqx = qw * qx, wqy = qw * qy, wqz = qw * qz
    const ux = 1 - 2 * (yy + zz), uy = 2 * (xy + wqz), uz = 2 * (xz - wqy)
    const wx_ = 2 * (xy - wqz), wy_ = 1 - 2 * (xx + zz), wz_ = 2 * (yz + wqx)
    const nx = 2 * (xz + wqy), ny = 2 * (yz - wqx), nz = 1 - 2 * (xx + yy)

    // Moving air: the cannon jet (fading) plus slow turbulence.
    const jet = Math.exp(-t / jt)
    const ax = jx * jet + air * Math.sin(1.3 * t + aph)
    const ay = jy * jet + air * 0.6 * Math.sin(0.9 * t + 2 * aph + 1)
    const az = jz * jet + air * Math.sin(1.1 * t + 3 * aph + 2)

    // Angular velocity in world space.
    const Wx = wx * ux + wy * wx_ + wz * nx
    const Wy = wx * uy + wy * wy_ + wz * ny
    const Wz = wx * uz + wy * wz_ + wz * nz

    // Gravity; through the plate the feather also has to push air out of the way (added mass).
    const gn = g * ny * ADDED_K
    let ex = -gn * nx
    let ey = g - gn * ny
    let ez = -gn * nz
    {
      let rx = vx - ax, ry = vy - ay, rz = vz - az
      const sp = Math.sqrt(rx * rx + ry * ry + rz * rz)
      const vn0 = rx * nx + ry * ny + rz * nz
      // Added-mass coupling: rotating the plate redirects the air it carries.
      // ṅ = ω × n;  a = −k·vn·ṅ − k/(1+k)·(ṅ·v)·n
      const ndx = Wy * nz - Wz * ny, ndy = Wz * nx - Wx * nz, ndz = Wx * ny - Wy * nx
      const ndv = ndx * rx + ndy * ry + ndz * rz
      ex += -ADDED * vn0 * ndx - ADDED_K * ndv * nx
      ey += -ADDED * vn0 * ndy - ADDED_K * ndv * ny
      ez += -ADDED * vn0 * ndz - ADDED_K * ndv * nz
      // Rotational lift (Magnus-like): a pitching plate deflects air, F ∝ ω_pitch × v.
      if (sp > 1e-4) {
        // pitch axis = v̂ × n (rotation about it changes the angle of attack)
        let pax = ry * nz - rz * ny, pay = rz * nx - rx * nz, paz = rx * ny - ry * nx
        const pl = Math.sqrt(pax * pax + pay * pay + paz * paz)
        if (pl > 1e-6) {
          pax /= pl
          pay /= pl
          paz /= pl
          const wp = Wx * pax + Wy * pay + Wz * paz
          const tl0 = Math.sqrt(Math.max(0, sp * sp - vn0 * vn0)) || 1
          const ch = (Math.abs((rx * ux + ry * uy + rz * uz) / tl0) * W + Math.abs((rx * wx_ + ry * wy_ + rz * wz_) / tl0) * H)
          const kr = swing * cn * ch * wp
          // (wp·pa) × v
          ex += kr * (pay * rz - paz * ry)
          ey += kr * (paz * rx - pax * rz)
          ez += kr * (pax * ry - pay * rx)
        }
      }
    }
    vx += ex * h
    vy += ey * h
    vz += ez * h

    // Relative wind split into through-plate and along-plate parts.
    let rx = vx - ax, ry = vy - ay, rz = vz - az
    const speed = Math.sqrt(rx * rx + ry * ry + rz * rz)
    let vn = rx * nx + ry * ny + rz * nz
    let tx = rx - vn * nx, ty = ry - vn * ny, tz = rz - vn * nz

    // Implicit drag (unconditionally stable even at launch speed).
    const kn = cn * speed + LIN
    const kt = ct * speed + LIN
    vn /= 1 + (kn / (1 + ADDED)) * h
    const ft = 1 / (1 + kt * h)
    tx *= ft
    ty *= ft
    tz *= ft
    rx = vn * nx + tx
    ry = vn * ny + ty
    rz = vn * nz + tz
    vx = ax + rx
    vy = ay + ry
    vz = az + rz

    // Aerodynamic force (per unit mass) on the plate.
    const fn = -kn * vn
    const Fnx = fn * nx, Fny = fn * ny, Fnz = fn * nz
    const Ftx = -kt * tx, Fty = -kt * ty, Ftz = -kt * tz

    // Lever arms: COM → centre of pressure, plus the leading-edge shift.
    const rcx = rcu * ux + rcw * wx_
    const rcy = rcu * uy + rcw * wy_
    const rcz = rcu * uz + rcw * wz_
    let lx = 0, ly = 0, lz = 0
    const tl = Math.sqrt(tx * tx + ty * ty + tz * tz)
    if (tl > 1e-4 && speed > 1e-4) {
      const dU = (tx * ux + ty * uy + tz * uz) / tl
      const dW = (tx * wx_ + ty * wy_ + tz * wz_) / tl
      const chord = Math.abs(dU) * W + Math.abs(dW) * H
      const k = (LEAD * chord) / speed // × tl/speed = cos(angle of attack)
      lx = tx * k
      ly = ty * k
      lz = tz * k
    }
    const px = rcx + lx, py = rcy + ly, pz = rcz + lz
    // τ = (rc + lead) × Fn + rc × Ft
    const tqx = py * Fnz - pz * Fny + (rcy * Ftz - rcz * Fty)
    const tqy = pz * Fnx - px * Fnz + (rcz * Ftx - rcx * Ftz)
    const tqz = px * Fny - py * Fnx + (rcx * Fty - rcy * Ftx)

    // To body frame (Rᵀ τ) and Euler's equations.
    const tu = tqx * ux + tqy * uy + tqz * uz
    const tw = tqx * wx_ + tqy * wy_ + tqz * wz_
    const tn = tqx * nx + tqy * ny + tqz * nz
    const gu = (inn - iv) * wy * wz
    const gw = (iu - inn) * wz * wx
    const gz = (iv - iu) * wx * wy
    wx += ((tu - gu) / iu) * h
    wy += ((tw - gw) / iv) * h
    wz += ((tn - gz) / inn) * h

    // Rotational air damping, from integrating the plate drag along its length:
    // moving through air:  α ≈ 2·cn·|v|·ω      spinning alone:  α ≈ 0.375·cn·L·ω²
    // Rotation about u sweeps the plate's height through the air, about w its width.
    // In-plane spin (about n) only meets the much weaker along-plate drag.
    const lin = 2 * cn * speed
    wx /= 1 + (ROT_DAMP + lin + 0.375 * cn * H * Math.abs(wx)) * h
    wy /= 1 + (ROT_DAMP + lin + 0.375 * cn * W * Math.abs(wy)) * h
    wz /= 1 + (ROT_DAMP + 2 * ct * speed + 0.375 * ct * Math.max(W, H) * Math.abs(wz)) * h

    // q̇ = ½ q ⊗ ω
    const hh = 0.5 * h
    const nqw = qw - hh * (qx * wx + qy * wy + qz * wz)
    const nqx = qx + hh * (qw * wx + qy * wz - qz * wy)
    const nqy = qy + hh * (qw * wy + qz * wx - qx * wz)
    const nqz = qz + hh * (qw * wz + qx * wy - qy * wx)
    const ql = 1 / Math.sqrt(nqw * nqw + nqx * nqx + nqy * nqy + nqz * nqz)
    qw = nqw * ql
    qx = nqx * ql
    qy = nqy * ql
    qz = nqz * ql

    x += vx * h
    y += vy * h
    z += vz * h
  }

  d[o + P.X] = x; d[o + P.Y] = y; d[o + P.Z] = z
  d[o + P.VX] = vx; d[o + P.VY] = vy; d[o + P.VZ] = vz
  d[o + P.QW] = qw; d[o + P.QX] = qx; d[o + P.QY] = qy; d[o + P.QZ] = qz
  d[o + P.WX] = wx; d[o + P.WY] = wy; d[o + P.WZ] = wz
}

/**
 * Screen transform + shade level for drawing. Writes [a, b, c, d, e, f, level]
 * into `out` (device px), for drawImage(…, -0.5, -0.5, 1, 1).
 */
export function featherTransform(d: Float32Array, o: number, sw: number, sh: number, dpr: number, out: Float32Array) {
  const qw = d[o + P.QW], qx = d[o + P.QX], qy = d[o + P.QY], qz = d[o + P.QZ]
  const xx = qx * qx, yy = qy * qy, zz = qz * qz
  const xy = qx * qy, xz = qx * qz, yz = qy * qz
  const wqx = qw * qx, wqy = qw * qy, wqz = qw * qz
  // Body axes in world space, then tilted into the camera (looking slightly down).
  const ux = 1 - 2 * (yy + zz), uy0 = 2 * (xy + wqz), uz0 = 2 * (xz - wqy)
  const wx = 2 * (xy - wqz), wy0 = 1 - 2 * (xx + zz), wz0 = 2 * (yz + wqx)
  const uy = uy0 * PITCH_C - uz0 * PITCH_S
  const uz = uy0 * PITCH_S + uz0 * PITCH_C
  const wy = wy0 * PITCH_C - wz0 * PITCH_S
  const wz = wy0 * PITCH_S + wz0 * PITCH_C
  const nx = uy * wz - uz * wy
  const ny = uz * wx - ux * wz
  const nz = ux * wy - uy * wx
  const a = ux * sw * dpr
  const b = uy * sw * dpr
  const c = wx * sh * dpr
  const e = wy * sh * dpr
  const mx = d[o + P.MQX]
  const my = d[o + P.MQY]
  out[0] = a
  out[1] = b
  out[2] = c
  out[3] = e
  out[4] = d[o + P.X] * dpr - (mx * a + my * c)
  out[5] = d[o + P.Y] * dpr - (mx * b + my * e)
  // The side facing the camera (at -z) has normal -n when n.z > 0.
  const s = nz > 0 ? -1 : 1
  const diffuse = Math.max(0, s * (nx * LX + ny * LY + nz * LZ))
  out[6] = Math.round((AMBIENT + (1 - AMBIENT) * diffuse) * (SHADE_LEVELS - 1))
}

// --- quaternions [w, x, y, z] --------------------------------------------------

type Q = [number, number, number, number]

function axisAngle(x: number, y: number, z: number, angle: number): Q {
  const s = Math.sin(angle / 2)
  return [Math.cos(angle / 2), x * s, y * s, z * s]
}

function mul(a: Q, b: Q): Q {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ]
}

/** Rotation taking unit vector a to unit vector b. */
function fromTo(ax: number, ay: number, az: number, bx: number, by: number, bz: number): Q {
  const dot = ax * bx + ay * by + az * bz
  if (dot < -0.99999) {
    // Opposite: 180° about any perpendicular axis.
    const px = Math.abs(ax) < 0.9 ? 1 : 0
    const py = px ? 0 : 1
    let cx = ay * 0 - az * py
    let cy = az * px - ax * 0
    let cz = ax * py - ay * px
    const l = Math.hypot(cx, cy, cz)
    cx /= l
    cy /= l
    cz /= l
    return [0, cx, cy, cz]
  }
  const cx = ay * bz - az * by
  const cy = az * bx - ax * bz
  const cz = ax * by - ay * bx
  const w = 1 + dot
  const l = Math.hypot(w, cx, cy, cz)
  return [w / l, cx / l, cy / l, cz / l]
}
