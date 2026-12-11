// Scene for the README GIF (`pnpm gif`): paper confetti from behind a card,
// then two corner cannons. scripts/record-gif.ts drives it with a virtual clock.
import { createRoot } from 'react-dom/client'
import { ConfettiLayer, fire, physics, preload, styles, type ConfettiConfig } from '../src'

const paper: ConfettiConfig = { ...styles.confetti, ...physics.paper, stream: 0, size: [9, 17] }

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

function Scene() {
  return (
    <>
      <ConfettiLayer name="behind" />
      <div className="card" id="card">
        <h1>🎉 You did it!</h1>
        <p>react-confetti-cannon</p>
        <button>Celebrate</button>
      </div>
    </>
  )
}

createRoot(document.getElementById('root')!).render(<Scene />)

const card = () => document.getElementById('card')
const w = window as unknown as Record<string, unknown>
w.__ready = Promise.all([preload(behind), preload(corners)])
w.__fireBehind = () => void fire(behind, { anchor: card })
w.__fireCorners = () => void fire(corners)
