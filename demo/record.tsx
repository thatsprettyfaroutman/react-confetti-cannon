// Scenes for the README GIFs (`pnpm gif`), driven by scripts/record-gif.ts with
// a virtual clock. `?scene=burst` (default), `driveby` or `editor`.
import { useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { ConfettiLayer, fire, physics, preload, styles, useConfetti, type ConfettiConfig } from '../src'
import { ConfettiEditor } from '../src/editor'

const paper: ConfettiConfig = { ...styles.confetti, ...physics.paper, stream: 0, size: [9, 17] }
const card = () => document.getElementById('card')
const scene = new URLSearchParams(location.search).get('scene') ?? 'burst'

// Burst: paper confetti from behind the card, then two corner cannons.
const behind: ConfettiConfig = {
  ...paper,
  burst: 70,
  lifetime: 4.3,
  layer: { rise: 'behind', fall: 'front' },
  cannons: [
    { x: 0.5, y: 0.7, angle: 0, spread: 100, power: 3.6 },
    { x: 0.2, y: 0.72, angle: -24, spread: 80, power: 3 },
    { x: 0.8, y: 0.72, angle: 24, spread: 80, power: 3 },
  ],
}
const corners: ConfettiConfig = {
  ...paper,
  burst: 60,
  lifetime: 3.2,
  cannons: [
    { x: 0, y: 1, angle: 32, spread: 34, power: 3.9 },
    { x: 1, y: 1, angle: -32, spread: 34, power: 3.9 },
  ],
}

// Drive-by: the card sways once across while its cannons stream behind it.
const DRIVE_SECONDS = 6
const drive: ConfettiConfig = {
  ...paper,
  burst: 0,
  stream: 230,
  streamDuration: 3.6,
  lifetime: 2.3,
  powerVariance: 0.35,
  layer: { rise: 'behind', fall: 'front' },
  cannons: [
    { x: 0.3, y: 0.6, angle: -8, spread: 50, power: 2.6 },
    { x: 0.7, y: 0.6, angle: 8, spread: 50, power: 2.6 },
  ],
}

// Editor: drag a cannon's aim, fire, drag it back (fake cursor: headless shows none).
const party: ConfettiConfig = {
  ...paper,
  burst: 70,
  lifetime: 3.6,
  layer: { rise: 'behind', fall: 'front' },
  cannons: [
    { x: 0.5, y: 0.7, angle: 0, spread: 90, power: 3.4 },
    { x: 0.2, y: 0.72, angle: -24, spread: 70, power: 2.9 },
    { x: 0.8, y: 0.72, angle: 24, spread: 70, power: 2.9 },
  ],
}
let fireParty = () => {}

function EditorScene() {
  const ref = useRef<HTMLDivElement>(null)
  const { fire } = useConfetti(party, { name: 'party', anchor: ref })
  fireParty = () => void fire()
  return (
    <>
      <ConfettiLayer name="behind" />
      <div className="card" id="card" ref={ref}>
        <h1>🎯 Aim with your mouse</h1>
        <p>react-confetti-cannon</p>
        <button>Celebrate</button>
      </div>
      <ConfettiEditor defaultOpen launcher={false} />
      <div id="cursor" />
    </>
  )
}

function Scene() {
  if (scene === 'editor') return <EditorScene />
  return (
    <>
      <ConfettiLayer name="behind" />
      <div className="card" id="card">
        <h1>{scene === 'driveby' ? '🚗 Drive-by confetti' : '🎉 You did it!'}</h1>
        <p>react-confetti-cannon</p>
        <button>Celebrate</button>
      </div>
    </>
  )
}

createRoot(document.getElementById('root')!).render(<Scene />)

const w = window as unknown as Record<string, unknown>
if (scene === 'editor') {
  localStorage.setItem('react-confetti-cannon:autofire', 'false') // fire on cue, not on every release
  document.body.style.paddingRight = '340px' // centre the card next to the panel
  const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2)
  const lerp = (a: { x: number; y: number }, b: { x: number; y: number }, u: number) => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u })
  let start: { x: number; y: number } | undefined
  // Where the pointer is at time t (s), and whether it's pressed: grab cannon 2's tip
  // (left, away from the panel), swing it out, let go, fire, swing it back, wander off.
  w.__pointer = (t: number) => {
    if (!start) {
      const tip = document.querySelectorAll('.rcc-svg > g')[1]?.querySelector('circle[r="8"]')
      if (!tip) return null
      const r = tip.getBoundingClientRect()
      start = { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    }
    const rest = { x: start.x - 70, y: start.y + 60 }
    const out = { x: start.x - 75, y: start.y + 26 }
    const p =
      t < 0.5 ? lerp(rest, start, ease(t / 0.5))
      : t < 1.5 ? lerp(start, out, ease((t - 0.6) / 0.8))
      : t < 4.6 ? out
      : t < 5.5 ? lerp(out, start, ease((t - 4.6) / 0.8))
      : lerp(start, rest, ease((t - 5.6) / 0.7))
    const down = (t >= 0.55 && t < 1.5) || (t >= 4.55 && t < 5.5)
    const cur = document.getElementById('cursor')
    if (cur) {
      cur.style.translate = `${p.x}px ${p.y}px`
      cur.style.scale = down ? '0.88' : '1'
    }
    return { ...p, down }
  }
  w.__ready = preload(party)
  w.__seconds = 6.4
  w.__cues = [{ at: 1.8, run: '__fire' }]
  w.__fire = () => fireParty()
} else if (scene === 'driveby') {
  // Moved by the (virtual) animation clock, one full sine: centre → right → left → centre.
  const sway = (now: number) => {
    const el = card()
    if (el) el.style.translate = `${(Math.sin((now / 1000 / DRIVE_SECONDS) * Math.PI * 2) * 175).toFixed(2)}px 0`
    requestAnimationFrame(sway)
  }
  requestAnimationFrame(sway)
  w.__ready = preload(drive)
  w.__seconds = DRIVE_SECONDS
  w.__cues = [{ at: 0.1, run: '__drive' }]
  w.__drive = () => void fire(drive, { anchor: card })
} else {
  w.__ready = Promise.all([preload(behind), preload(corners)])
  w.__seconds = 4.8
  w.__cues = [
    { at: 0.12, run: '__fireBehind' },
    { at: 1.25, run: '__fireCorners' },
  ]
  w.__fireBehind = () => void fire(behind, { anchor: card })
  w.__fireCorners = () => void fire(corners)
}
