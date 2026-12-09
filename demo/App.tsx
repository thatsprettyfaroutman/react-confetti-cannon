import { useEffect, useRef, useState } from 'react'
import { circle, defineConfetti, emoji, rect, stats, streamer, useConfetti, type ConfettiStats } from '../src'
import { ConfettiEditor } from '../src/editor'
import { feather, hasBrandFeather } from './feathers'

const BRAND = ['#8383D2', '#3A3AA1', '#40B84C', '#137547', '#FFFFFF']

const classic = defineConfetti({
  cannons: [
    { x: 0, y: 1, angle: 35, spread: 40, power: 4.4 },
    { x: 1, y: 1, angle: -35, spread: 40, power: 4.4 },
  ],
  burst: 110,
  stream: 70,
  streamDuration: 1.2,
  shapes: [rect(), rect({ aspect: 1, weight: 0.5 }), circle({ weight: 0.4 }), streamer({ weight: 0.35, scale: 1.6 })],
})

const feathers = defineConfetti({
  cannons: [
    { x: 0.1, y: 1, angle: 18, spread: 30, power: 3.6 },
    { x: 0.9, y: 1, angle: -18, spread: 30, power: 3.6 },
  ],
  burst: 45,
  stream: 40,
  streamDuration: 1.5,
  size: [18, 30],
  gravity: 0.8,
  lifetime: 16,
  shapes: [
    feather({
      colors: [
        ...BRAND.slice(0, 4),
        { gradient: ['#8383D2', '#3A3AA1'] },
        { gradient: ['#40B84C', '#137547'], angle: 20 },
      ],
    }),
  ],
})

// Same feathers with the regular paper-confetti physics, for comparison.
const feathersClassic = defineConfetti({
  ...feathers,
  motion: 'tumble',
  drag: 4,
  flutter: 1.2,
  spin: 0.6,
})

const pop = defineConfetti({
  cannons: [{ x: 0.5, y: 0.5, angle: 0, spread: 360, power: 1.1 }],
  burst: 70,
  size: [6, 12],
  drag: 4.5,
  colors: BRAND,
  shapes: [rect({ radius: 0.3 }), circle(), feather({ scale: 1.8, weight: 0.5 })],
})

const emojis = defineConfetti({
  cannons: [{ x: 0.5, y: 1, angle: 0, spread: 70, power: 4.6 }],
  burst: 50,
  size: [22, 36],
  spin: 0.4,
  shapes: [emoji('🎉'), emoji('✨', { weight: 0.6 }), emoji('🪶', { motion: 'feather' })],
})

const stress = defineConfetti({
  cannons: [
    { x: 0.25, y: 1, angle: 8, spread: 60, power: 4.6 },
    { x: 0.75, y: 1, angle: -8, spread: 60, power: 4.6 },
  ],
  burst: 1500,
  shapes: [rect(), circle({ weight: 0.4 }), streamer({ weight: 0.3, scale: 1.5 })],
})

export function App() {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const presets = [
    { title: 'Classic', note: 'Two corner cannons, burst + stream', ...useConfetti(classic, { name: 'classic' }) },
    {
      title: 'Feathers',
      note: hasBrandFeather ? 'Brand feather, 3D feather physics' : 'Generic feather (add demo/private/*feather*.svg)',
      ...useConfetti(feathers, { name: 'feathers' }),
    },
    { title: 'Feathers · classic', note: 'Same feathers, paper-confetti physics', ...useConfetti(feathersClassic, { name: 'feathers classic' }) },
    { title: 'Emoji', note: '🎉 ✨ 🪶 as pieces', ...useConfetti(emojis, { name: 'emoji' }) },
    { title: 'Stress', note: '3000 pieces at once', ...useConfetti(stress, { name: 'stress' }) },
  ]
  const signup = useConfetti(pop, { name: 'button pop', anchor: buttonRef })

  return (
    <>
      <main className="page">
        <header>
          <h1>react-confetti-cannon</h1>
          <p className="lead">
            Press <kbd>⌥C</kbd> (or the 🎉 button) to open the editor. Drag cannons, tune, then <em>Copy config</em>.
          </p>
        </header>

        <div className="presets">
          {presets.map((p) => (
            <button key={p.title} className="preset" onClick={() => p.fire()}>
              <strong>{p.title}</strong>
              <span>{p.note}</span>
            </button>
          ))}
        </div>

        <section className="card">
          <strong>Anchored to an element</strong>
          <p>This cannon lives inside the button, so it follows the layout and scrolling.</p>
          <button ref={buttonRef} className="cta" onClick={() => signup.fire()}>
            You're covered!
          </button>
        </section>
      </main>
      <Hud />
      <ConfettiEditor />
    </>
  )
}

/** Polls instead of running its own rAF, so you can see the engine's loop really goes idle. */
function Hud() {
  const [s, setS] = useState<ConfettiStats>(stats())
  useEffect(() => {
    const id = setInterval(() => setS(stats()), 200)
    return () => clearInterval(id)
  }, [])
  return (
    <div className="hud">
      <span>
        loop <b className={s.running ? 'on' : ''}>{s.running ? 'running' : 'idle'}</b>
      </span>
      <span>
        pieces <b>{s.particles}</b>
      </span>
      <span>
        fps <b>{s.running ? Math.round(s.fps) : '–'}</b>
      </span>
      <span>
        frame <b>{s.running ? `${s.frameMs.toFixed(2)}ms` : '–'}</b>
      </span>
      <span>
        sprites <b>{s.sprites}</b>
      </span>
    </div>
  )
}
