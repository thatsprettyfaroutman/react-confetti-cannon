import { useEffect, useRef, useState } from 'react'
import { ConfettiLayer, PHYSICS_LABELS, physics, stats, styles, useConfetti, type Cannon, type ConfettiConfig, type ConfettiStats, type PhysicsName } from '../src'
import { ConfettiEditor } from '../src/editor'
import { BEHIND } from './cannons'
import { brandColorsStyle, brandStyle } from './feathers'
import { ModalDemo } from './ModalDemo'

const STYLES: Record<string, { label: string; config: ConfettiConfig }> = {
  ...(brandStyle ? { brand: { label: 'SafetyWing feathers', config: brandStyle } } : {}),
  ...(brandColorsStyle ? { brandColors: { label: 'SafetyWing feathers · brand colours', config: brandColorsStyle } } : {}),
  confetti: { label: 'Confetti', config: styles.confetti },
  pastel: { label: 'Pastel', config: styles.pastel },
  metallic: { label: 'Metallic', config: styles.metallic },
  feathers: { label: 'Feathers', config: styles.feathers },
  emoji: { label: 'Emoji', config: styles.emoji },
}

// CC0 samples from Freesound & co (demo/public/sfx/CREDITS.md), vs the built-in cork.
const sfx = (...names: string[]) => ({ src: names.map((n) => `${import.meta.env.BASE_URL}sfx/${n}.mp3`) })
const hen = (...names: string[]) => sfx(...names.map((n) => `chickens/${n}`))
const HENS = ['bawk-1', 'bawk-2', 'bawk-3', 'chatty-1', 'chatty-2', 'chatty-3', 'hen-call-1', 'hen-call-2', 'hen-call-3', 'bwack', 'cluck', 'squawk-1', 'squawk-2', 'squawk-3', 'cartoon-squawk', 'cackle-1', 'cackle-2', 'alarm', 'angry']
const SOUNDS: Record<string, { label: string; group?: string; sound: ConfettiConfig['sound'] }> = {
  builtin: { label: 'Champagne cork (built-in)', sound: true },
  off: { label: 'Off', sound: false },
  'party-popper': { label: 'Party popper', group: 'Pops', sound: sfx('party-popper') },
  'balloon-pop': { label: 'Balloon pop', group: 'Pops', sound: sfx('balloon-pop') },
  'confetti-pop': { label: 'Confetti pop', group: 'Pops', sound: sfx('confetti-pop') },
  pop: { label: 'Pop', group: 'Pops', sound: sfx('pop') },
  plop: { label: 'Plop', group: 'Pops', sound: sfx('plop') },
  pops: { label: 'Mixed pops', group: 'Pops', sound: sfx('party-popper', 'balloon-pop', 'cork', 'plop') },
  hens: { label: '🐔 Any hen (random each fire)', group: 'Chickens', sound: hen(...HENS) },
  bawk: { label: 'Bawk', group: 'Chickens', sound: hen('bawk-1', 'bawk-2', 'bawk-3') },
  chatty: { label: 'Chatty hen', group: 'Chickens', sound: hen('chatty-1', 'chatty-2', 'chatty-3') },
  'hen-call': { label: 'Hen call', group: 'Chickens', sound: hen('hen-call-1', 'hen-call-2', 'hen-call-3') },
  bwack: { label: 'Bwack!', group: 'Chickens', sound: hen('bwack') },
  cluck: { label: 'Cluck', group: 'Chickens', sound: hen('cluck') },
  squawk: { label: 'Squawk', group: 'Chickens', sound: hen('squawk-1', 'squawk-2', 'squawk-3') },
  'cartoon-squawk': { label: 'Cartoon squawk', group: 'Chickens', sound: hen('cartoon-squawk') },
  cackle: { label: 'Cackle', group: 'Chickens', sound: hen('cackle-1', 'cackle-2') },
  alarm: { label: 'Alarm call', group: 'Chickens', sound: hen('alarm') },
  angry: { label: 'Angry chicken', group: 'Chickens', sound: hen('angry') },
  chicks: { label: 'Chicks', group: 'Chickens', sound: hen('chick-1', 'chick-2') },
  rooster: { label: 'Rooster (random)', group: 'Chickens', sound: hen('rooster-crow', 'cockadoodledoo', 'rooster-scream', 'rooster-call') },
  wings: { label: 'Wing flaps', group: 'Chickens', sound: hen('wings') },
  barnyard: { label: 'Barnyard chaos (all of them)', group: 'Chickens', sound: hen(...HENS, 'chick-1', 'chick-2', 'rooster-crow', 'cockadoodledoo', 'rooster-scream', 'rooster-call', 'wings') },
}
// Extra choices for the editor's Style and Sound menus.
const EDITOR_STYLES = Object.fromEntries(Object.entries(STYLES).filter(([k]) => k.startsWith('brand')).map(([, s]) => [s.label, s.config]))
const EDITOR_SOUNDS = Object.fromEntries(
  Object.values(SOUNDS)
    .filter((s) => typeof s.sound === 'object')
    .map((s) => [s.group ? `${s.group}: ${s.label}` : s.label, s.sound]),
)
const soundGroups = [...new Set(Object.values(SOUNDS).map((s) => s.group))]

const CORNERS: Cannon[] = [
  { x: 0.04, y: 1, angle: 28, spread: 36, power: 4 },
  { x: 0.96, y: 1, angle: -28, spread: 36, power: 4 },
]
const STRESS: Cannon[] = [
  { x: 0.25, y: 1, angle: 8, spread: 60, power: 4.4 },
  { x: 0.75, y: 1, angle: -8, spread: 60, power: 4.4 },
]
const POP: Cannon[] = [{ x: 0.5, y: 0.5, angle: 0, spread: 360, power: 1.1 }]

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
  const [soundKey, setSoundKey] = useStored<string>('sound', 'builtin', (v) => v in SOUNDS)
  const style = { ...STYLES[styleKey].config, sound: SOUNDS[soundKey].sound }
  const phys = physics[physicsKey]

  const main = useConfetti({ ...style, ...phys, cannons: CORNERS }, { name: 'main' })
  const pop = useConfetti({ ...style, ...phys, cannons: POP, burst: 60, stream: 0 }, { name: 'button pop', anchor: buttonRef })
  const hero = useConfetti(
    { ...style, ...phys, cannons: BEHIND, burst: 164, layer: { rise: 'behind', fall: 'front' } },
    { name: 'behind the card', anchor: heroRef },
  )

  // 🚗 Drive-by: the card sways while its cannons stream; anchored streams follow it every frame.
  const [driving, setDriving] = useState(false)
  useEffect(() => {
    const el = heroRef.current
    if (!driving || !el) return
    const sway = el.animate([{ transform: 'translateX(-160px)' }, { transform: 'translateX(160px)' }], {
      duration: 2400,
      iterations: Infinity,
      direction: 'alternate',
      easing: 'ease-in-out',
      composite: 'add',
    })
    const shoot = () => void hero.fire({ burst: 12, stream: 160, streamDuration: 2.4, sound: false })
    shoot()
    const t = setInterval(shoot, 2400)
    return () => {
      sway.cancel()
      clearInterval(t)
      hero.stop() // the stream ends here; what's already flying lands
    }
  }, [driving, hero])
  const stress = useConfetti({ ...style, ...phys, cannons: STRESS, burst: 1500, stream: 0 }, { name: 'stress' })

  return (
    <>
      <main className="page">
        <header>
          <h1>react-confetti-cannon</h1>
          <p className="lead">
            Pick a style and physics, fire. Press <kbd>⌥C</kbd> (or the 🎉 button) for the editor.
          </p>
          <p className="links">
            <a href="https://github.com/thatsprettyfaroutman/react-confetti-cannon">GitHub</a>
            <a href="https://www.npmjs.com/package/react-confetti-cannon">npm</a>
            <code>npm i react-confetti-cannon</code>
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
          <label className="field">
            <span>Sound</span>
            <select value={soundKey} onChange={(e) => setSoundKey(e.target.value)}>
              {soundGroups.map((g) => {
                const opts = Object.entries(SOUNDS)
                  .filter(([, s]) => s.group === g)
                  .map(([k, s]) => (
                    <option key={k} value={k}>
                      {s.label}
                    </option>
                  ))
                return g ? (
                  <optgroup key={g} label={g}>
                    {opts}
                  </optgroup>
                ) : (
                  opts
                )
              })}
            </select>
          </label>
          <div className="actions">
            <button className="cta" onClick={() => main.fire()}>
              Fire
            </button>
            <button className="ghost" title="3000 pieces at once" onClick={() => stress.fire()}>
              Stress ×3000
            </button>
            <button className={`ghost${driving ? ' on' : ''}`} title="Sway the card while it streams confetti" onClick={() => setDriving(!driving)}>
              {driving ? '🛑 Stop' : '🚗 Drive-by'}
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
          <strong>In a modal</strong>
          <p>A Radix Dialog with cannons anchored to it: confetti rises behind the modal and falls in front.</p>
          <ModalDemo config={{ ...style, ...phys }} />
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
      <ConfettiEditor styles={EDITOR_STYLES} sounds={EDITOR_SOUNDS} />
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
