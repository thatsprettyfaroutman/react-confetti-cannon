// Standalone share page: just the "behind the card" celebrate button.
// Champagne cork every time, except every 5th click: a hen.
import { StrictMode, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { ConfettiDevTools, ConfettiLayer, physics, preload, styles, useConfetti, type ConfettiConfig, type SoundConfig } from '../src'
import { BEHIND } from './cannons'
import { brandStyle } from './feathers'
import './demo.css'

// Relative to the page, so the built folder works wherever it's hosted.
const sfx = (name: string) => `${import.meta.env.BASE_URL}sfx/${name}.mp3`
const CORK: SoundConfig = { src: sfx('cork') }
const HEN: SoundConfig = { src: ['hen-call-1', 'hen-call-2', 'hen-call-3'].map((n) => sfx(`chickens/${n}`)) }
const HEN_EVERY = 5

const CONFIG: ConfettiConfig = {
  ...(brandStyle ?? styles.feathers),
  ...physics.paper,
  cannons: BEHIND,
  burst: 164,
  layer: { rise: 'behind', fall: 'front' },
  sound: CORK,
}

function Celebrate() {
  const cardRef = useRef<HTMLElement>(null)
  const clicks = useRef(0)
  const { fire } = useConfetti(CONFIG, { name: 'celebrate', anchor: cardRef })

  // Fetch + decode the hen up front so the 5th click isn't late.
  useEffect(() => void preload({ ...CONFIG, sound: HEN }), [])

  const celebrate = () => {
    clicks.current++
    fire(clicks.current % HEN_EVERY === 0 ? { sound: HEN } : undefined)
  }

  return (
    <main className="page">
      <ConfettiLayer name="behind" />
      <section ref={cardRef} className="card hero">
        <strong>Behind the card</strong>
        <p>These cannons sit behind this card: pieces rise behind it, then fall in front.</p>
        <button className="cta" onClick={celebrate}>
          Celebrate
        </button>
      </section>
      {/* ?confetti in the URL (or confetti.edit() in the console) opens the editor. */}
      <ConfettiDevTools styles={brandStyle && { 'SafetyWing feathers': brandStyle }} sounds={{ 'Champagne cork': CORK, 'Hen call': HEN }} />
    </main>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Celebrate />
  </StrictMode>,
)
