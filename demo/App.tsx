import { useEffect, useRef, useState } from 'react'
import { ConfettiLayer, PHYSICS_LABELS, physics, stats, styles, useConfetti, type Cannon, type ConfettiConfig, type ConfettiStats, type PhysicsName } from '../src'
import { ConfettiEditor } from '../src/editor'
import { brandColorsStyle, brandStyle } from './feathers'

const STYLES: Record<string, { label: string; config: ConfettiConfig }> = {
  ...(brandStyle ? { brand: { label: 'SafetyWing feathers', config: brandStyle } } : {}),
  ...(brandColorsStyle ? { brandColors: { label: 'SafetyWing feathers · brand colours', config: brandColorsStyle } } : {}),
  confetti: { label: 'Confetti', config: styles.confetti },
  pastel: { label: 'Pastel', config: styles.pastel },
  metallic: { label: 'Metallic', config: styles.metallic },
  feathers: { label: 'Feathers', config: styles.feathers },
  emoji: { label: 'Emoji', config: styles.emoji },
}

const CORNERS: Cannon[] = [
  { x: 0.04, y: 1, angle: 28, spread: 36, power: 4 },
  { x: 0.96, y: 1, angle: -28, spread: 36, power: 4 },
]
const STRESS: Cannon[] = [
  { x: 0.25, y: 1, angle: 8, spread: 60, power: 4.4 },
  { x: 0.75, y: 1, angle: -8, spread: 60, power: 4.4 },
]
const POP: Cannon[] = [{ x: 0.5, y: 0.5, angle: 0, spread: 360, power: 1.1 }]
// Hidden behind the hero card, aimed up past its top edge (tuned in the editor).
const BEHIND: Cannon[] = [
  { x: 0.501, y: 0.715, angle: 0, spread: 104, power: 3.8 },
  { x: 0.274, y: 0.722, angle: -21.5, spread: 84, power: 3.1 },
  { x: 0.726, y: 0.722, angle: 21.5, spread: 84, power: 3.1 },
]

/** useState persisted in localStorage, so reloads keep your picks. */
function useStored<T extends string>(key: string, initial: T, valid: (v: string) => boolean) {
  const [value, setValue] = useState<T>(() => {
    const v = localStorage.getItem(`demo:${key}`)
    return v && valid(v) ? (v as T) : initial
  })
  return [value, (v: T) => (localStorage.setItem(`demo:${key}`, v), setValue(v))] as const
}

export function App() {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const heroRef = useRef<HTMLElement>(null)
  // Default: the winner (SafetyWing feathers + paper physics), when the brand SVG is present.
  const [styleKey, setStyleKey] = useStored<string>('style', brandStyle ? 'brand' : 'confetti', (v) => v in STYLES)
  const [physicsKey, setPhysicsKey] = useStored<PhysicsName>('physics', 'paper', (v) => v in physics)
  const [soundKey, setSoundKey] = useStored<'on' | 'off'>('sound', 'on', (v) => v === 'on' || v === 'off')
  const style = { ...STYLES[styleKey].config, sound: soundKey === 'on' }
  const phys = physics[physicsKey]

  const main = useConfetti({ ...style, ...phys, cannons: CORNERS }, { name: 'main' })
  const pop = useConfetti({ ...style, ...phys, cannons: POP, burst: 60, stream: 0 }, { name: 'button pop', anchor: buttonRef })
  const hero = useConfetti(
    { ...style, ...phys, cannons: BEHIND, burst: 164, layer: { rise: 'behind', fall: 'front' } },
    { name: 'behind the card', anchor: heroRef },
  )
  const stress = useConfetti({ ...style, ...phys, cannons: STRESS, burst: 1500, stream: 0 }, { name: 'stress' })

  return (
    <>
      <main className="page">
        <header>
          <h1>react-confetti-cannon</h1>
          <p className="lead">
            Pick a style and physics, fire. Press <kbd>⌥C</kbd> (or the 🎉 button) for the editor.
          </p>
        </header>

        <section className="controls">
          <label className="field">
            <span>Style</span>
            <select value={styleKey} onChange={(e) => setStyleKey(e.target.value)}>
              {Object.entries(STYLES).map(([k, s]) => (
                <option key={k} value={k}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Physics</span>
            <select value={physicsKey} onChange={(e) => setPhysicsKey(e.target.value as PhysicsName)}>
              {(Object.keys(physics) as PhysicsName[]).map((k) => (
                <option key={k} value={k}>
                  {PHYSICS_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
          <div className="actions">
            <button className="cta" onClick={() => main.fire()}>
              Fire
            </button>
            <button className="ghost" title="3000 pieces at once" onClick={() => stress.fire()}>
              Stress ×3000
            </button>
            <button className="ghost" title="Synthesised party-popper sound" onClick={() => setSoundKey(soundKey === 'on' ? 'off' : 'on')}>
              {soundKey === 'on' ? '🔊 Sound' : '🔇 Muted'}
            </button>
          </div>
        </section>

        <ConfettiLayer name="behind" />
        <section ref={heroRef} className="card hero">
          <strong>Behind the card</strong>
          <p>These cannons sit behind this card: pieces rise behind it, then fall in front.</p>
          <button className="cta" onClick={() => hero.fire()}>
            Celebrate
          </button>
        </section>

        <section className="card">
          <strong>Anchored to an element</strong>
          <p>This cannon lives inside the button, so it follows the layout and scrolling.</p>
          <button ref={buttonRef} className="cta" onClick={() => pop.fire()}>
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
