// Scenes for the README GIFs (`pnpm gif`), driven by scripts/record-gif.ts with
// a virtual clock. `?scene=burst` (default) or `?scene=driveby`.
import { createRoot } from 'react-dom/client'
import { ConfettiLayer, fire, physics, preload, styles, type ConfettiConfig } from '../src'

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

function Scene() {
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
if (scene === 'driveby') {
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
