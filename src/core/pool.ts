/**
 * All particle state lives in one interleaved Float32Array (STRIDE floats per
 * piece). Removing a piece is a single `copyWithin`, nothing is allocated per
 * frame, and each piece's fields sit next to each other in memory.
 */
let f = 0
// shared
export const X = f++
export const Y = f++
export const Z = f++
export const VX = f++
export const VY = f++
export const VZ = f++
export const SIZE = f++
export const AGE = f++
export const LIFE = f++
export const SPRITE = f++
export const GROUP = f++
export const MODE = f++ // 0 = tumble, 1 = feather
export const GRAV = f++ // px/s²
export const LAYER = f++ // draw target id (0 = top canvas)
export const LNEXT = f++ // target to move to once falling, -1 = none
export const CLIP = f++ // clip slot id (cannon `clip`), -1 = none
// tumble (2D + fake flip)
export const ROT = f++
export const VROT = f++
export const FLIP = f++
export const VFLIP = f++
export const DRAG = f++
export const PHASE = f++
export const FREQ = f++
export const SWAY = f++
// feather (2D falling-leaf model in the screen plane + visual roll)
export const TH = f++ // shaft angle in screen space (tip → quill), rad
export const OM = f++ // angular velocity, rad/s
export const CHORD = f++ // plate chord (feather length) px
export const MR = f++ // mass ratio m / (ρ l²)
export const GF = f++ // gravity for this feather, px/s²
export const KA = f++ // drag A (APW)
export const KB = f++ // drag B
export const KT = f++ // translational lift C_T
export const KR = f++ // rotational lift C_R
export const MU = f++ // rotational damping μ
export const CURL = f++ // righting moment from vane curvature
export const ROLL = f++ // resting roll around the shaft, rad
export const RPH = f++ // roll wobble phase
export const ALPHA = f++ // sprite's own shaft angle, rad
export const MQX = f++ // centre of mass in quad coords (-0.5…0.5), for drawing
export const MQY = f++
export const JX = f++ // cannon air-jet velocity at launch, px/s
export const JY = f++
export const JT = f++ // jet decay time, s
export const AIR = f++ // turbulence speed, px/s
export const APH = f++ // turbulence phase
export const STRIDE = f

export class Pool {
  cap = 0
  n = 0
  d = new Float32Array(0)

  ensure(min: number) {
    if (min <= this.cap) return
    const cap = Math.max(256, this.cap * 2, min)
    const next = new Float32Array(cap * STRIDE)
    next.set(this.d)
    this.d = next
    this.cap = cap
  }
}
