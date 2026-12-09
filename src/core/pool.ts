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
// tumble (2D + fake flip)
export const ROT = f++
export const VROT = f++
export const FLIP = f++
export const VFLIP = f++
export const DRAG = f++
export const PHASE = f++
export const FREQ = f++
export const SWAY = f++
// feather (3D rigid body)
export const QW = f++
export const QX = f++
export const QY = f++
export const QZ = f++
export const WX = f++ // body angular velocity about u (sprite x)
export const WY = f++ // … about w (sprite y)
export const WZ = f++ // … about n (plate normal)
export const IU = f++ // inertia / mass, px²
export const IV = f++
export const IN = f++
export const RCX = f++ // centre of mass → centre of pressure, body px
export const RCY = f++
export const MQX = f++ // centre of mass in quad coords (-0.5…0.5), for drawing
export const MQY = f++
export const DIMW = f++ // body size in px
export const DIMH = f++
export const CN = f++ // quadratic drag through the plate, 1/px
export const CT = f++ // quadratic drag along the plate, 1/px
export const JX = f++ // cannon air-jet velocity at launch, px/s
export const JY = f++
export const JZ = f++
export const JT = f++ // jet decay time, s
export const SWING = f++ // rotational lift factor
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
