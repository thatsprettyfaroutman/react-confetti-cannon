import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { DEFAULT_COLORS, defaults, FEATHER_DEFAULTS, resolveConfig } from '../core/defaults'
import { anchorRect, anchorTarget, clipViewBox, minPowerOf, type PreviewPath } from '../core/engine'
import { engine, mergeConfig, registry, withCodeClips, type RegistryEntry } from '../core/registry'
import type { Anchor, Cannon, CannonClip, ColorSpec, ConfettiConfig, FeatherConfig, Paint, ResolvedConfig } from '../core/types'
import { PHYSICS_LABELS, physics, type PhysicsName } from '../presets/physics'
import { styles as builtinStyles } from '../presets/styles'
import { CSS } from './styles'

/** Which physics preset the current values match, or '' for custom. */
function physicsMatch(cfg: ResolvedConfig): PhysicsName | '' {
  for (const k of Object.keys(physics) as PhysicsName[]) {
    const p = physics[k]
    if (cfg.motion !== p.motion) continue
    if (p.motion === 'tumble' && (cfg.gravity !== p.gravity || cfg.drag !== p.drag || cfg.flutter !== p.flutter || cfg.spin !== p.spin)) continue
    if (p.motion === 'feather' && (Object.keys(p.feather) as (keyof typeof p.feather)[]).some((f) => cfg.feather[f] !== p.feather[f])) continue
    return k
  }
  return ''
}

export interface ConfettiEditorProps {
  /** Toggle shortcut. Default `alt+c` (⌥C). */
  hotkey?: string
  /** Start open. Otherwise the open state is remembered per tab. */
  defaultOpen?: boolean
  /** Show the small 🎉 button that opens the editor. Default true. */
  launcher?: boolean
  /**
   * Extra looks for the Style menu, next to the built-in presets, e.g.
   * `{ 'Logo feathers': { shapes: [svg('/feather.svg')], colors } }`. Shapes,
   * colours and size are taken from each.
   */
  styles?: Record<string, ConfettiConfig>
  /** Extra choices for the Sound menu, e.g. `{ Cork: { src: '/sfx/cork.mp3' } }`. */
  sounds?: Record<string, ConfettiConfig['sound']>
}

/** Style/sound choices: built-ins plus whatever the app passed in. */
const choices = { styles: {} as Record<string, ConfettiConfig>, sounds: {} as Record<string, ConfettiConfig['sound']> }
const allStyles = (): Record<string, ConfettiConfig> => ({ ...builtinStyles, ...choices.styles })

/**
 * Overrides are saved as JSON, but shapes are code. A picked style is stored by
 * name (`$style`) and its shapes are looked up again here.
 */
type Override = ConfettiConfig & { $style?: string }
function expand(o: Override): Override {
  const st = o.$style ? allStyles()[o.$style] : undefined
  const { shapes: _drop, ...rest } = o
  return st?.shapes ? { ...rest, shapes: st.shapes } : rest
}

const PREFIX = 'react-confetti-cannon:'
const PX_PER_POWER = 40

type NumKey = 'burst' | 'stream' | 'streamDuration' | 'gravity' | 'drag' | 'flutter' | 'spin' | 'powerVariance' | 'lifetime'
type Editable = Pick<ResolvedConfig, NumKey | 'cannons' | 'size' | 'feather' | 'motion' | 'colors' | 'colorWeights' | 'sound' | 'anchor'> & Partial<Pick<ResolvedConfig, 'shapes'>>
type FeatherKey = keyof FeatherConfig

const NUM_FIELDS: { key: NumKey; label: string; min: number; max: number; step: number }[] = [
  { key: 'burst', label: 'Burst', min: 0, max: 500, step: 1 },
  { key: 'stream', label: 'Stream', min: 0, max: 1000, step: 1 },
  { key: 'streamDuration', label: 'Stream s', min: 0.1, max: 10, step: 0.1 },
  { key: 'gravity', label: 'Gravity', min: 0, max: 4, step: 0.01 },
  { key: 'drag', label: 'Drag', min: 0, max: 12, step: 0.05 },
  { key: 'flutter', label: 'Flutter', min: 0, max: 4, step: 0.05 },
  { key: 'spin', label: 'Spin', min: 0, max: 4, step: 0.05 },
  { key: 'lifetime', label: 'Lifetime', min: 1, max: 30, step: 0.5 },
]

/** Only affect paper (tumble) pieces. */
const TUMBLE_ONLY = new Set<NumKey>(['drag', 'flutter', 'spin'])

const FEATHER_FIELDS: { key: FeatherKey; label: string; min: number; max: number; step: number; hint: string }[] = [
  { key: 'fall', label: 'Fall speed', min: 0.02, max: 0.6, step: 0.005, hint: 'Fall speed lying flat, viewport-heights/s' },
  { key: 'swing', label: 'Swing size', min: 0.5, max: 8, step: 0.1, hint: 'Wider, slower swings' },
  { key: 'glide', label: 'Glide', min: 1.2, max: 10, step: 0.1, hint: 'Higher = longer glides between swings' },
  { key: 'lift', label: 'Lift', min: 0, max: 3, step: 0.05, hint: 'How much each swing swoops up at its end' },
  { key: 'soften', label: 'Soften', min: 0.1, max: 5, step: 0.05, hint: 'Rotational damping: higher = rounder, calmer rocking' },
  { key: 'curl', label: 'Curl', min: 0, max: 1, step: 0.01, hint: 'Vane curvature: keeps it rocking level instead of diving' },
  { key: 'weight', label: 'Weight', min: 0.2, max: 4, step: 0.05, hint: 'Heavier = more momentum, swoops further, can tumble' },
  { key: 'roll', label: 'Roll', min: 0, max: 1, step: 0.01, hint: 'Visual turn around the shaft (3D look)' },
  { key: 'air', label: 'Air', min: 0, max: 0.3, step: 0.005, hint: 'Random air currents' },
  { key: 'jet', label: 'Jet', min: 0, max: 0.6, step: 0.01, hint: 'How long the cannon blast carries feathers, s' },
]

const CANNON_FIELDS: { key: keyof Cannon & string; label: string; min: number; max: number; step: number }[] = [
  { key: 'x', label: 'X', min: 0, max: 1, step: 0.001 },
  { key: 'y', label: 'Y', min: 0, max: 1, step: 0.001 },
  { key: 'angle', label: 'Angle', min: -180, max: 180, step: 0.5 },
  { key: 'spread', label: 'Spread', min: 0, max: 360, step: 1 },
  { key: 'power', label: 'Power max', min: 0, max: 10, step: 0.05 },
  { key: 'minPower', label: 'Power min', min: 0, max: 10, step: 0.05 },
]

const round = (v: number, step = 0.001) => {
  const decimals = Math.max(0, Math.ceil(-Math.log10(step)))
  return Number((Math.round(v / step) * step).toFixed(decimals))
}
const fmt = (v: number) => String(round(v))
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const DEG = Math.PI / 180
const dir = (deg: number) => ({ x: Math.sin(deg * DEG), y: -Math.cos(deg * DEG) })

// --- persistence --------------------------------------------------------------

const storage = () => {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

function loadOverrides() {
  const ls = storage()
  if (!ls) return
  const reg = registry()
  for (let i = 0; i < ls.length; i++) {
    const key = ls.key(i)
    if (!key?.startsWith(`${PREFIX}override:`)) continue
    try {
      reg.overrides.set(key.slice(`${PREFIX}override:`.length), expand(JSON.parse(ls.getItem(key)!)))
    } catch {
      /* ignore corrupt entries */
    }
  }
  reg.emit()
}

function saveOverride(name: string, override: Override | undefined) {
  registry().setOverride(name, override && expand(override))
  const ls = storage()
  if (!ls) return
  if (override) {
    const { shapes: _code, ...json } = override // shapes come back from $style
    ls.setItem(`${PREFIX}override:${name}`, JSON.stringify(json))
  }
  else ls.removeItem(`${PREFIX}override:${name}`)
}

const usePersisted = <T,>(key: string, initial: T, store: 'local' | 'session' = 'local') => {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = (store === 'local' ? localStorage : sessionStorage).getItem(PREFIX + key)
      return raw == null ? initial : (JSON.parse(raw) as T)
    } catch {
      return initial
    }
  })
  const set = useCallback(
    (v: T) => {
      setValue(v)
      try {
        ;(store === 'local' ? localStorage : sessionStorage).setItem(PREFIX + key, JSON.stringify(v))
      } catch {
        /* private mode etc. */
      }
    },
    [key, store],
  )
  return [value, set] as const
}

// --- style & sound menus ---------------------------------------------------------

const shapeIds = (c: { shapes?: ConfettiConfig['shapes'] }) => (c.shapes ?? []).map((sh) => sh.id).join('|')

/** Which style the shapes come from, by shape ids ('' = only in code). */
function styleMatch(cfg: Pick<ResolvedConfig, 'shapes'>): string {
  const ids = shapeIds(cfg)
  return Object.entries(allStyles()).find(([, st]) => st.shapes && shapeIds(st) === ids)?.[0] ?? ''
}

const SOUND_OFF = 'off'
const SOUND_POP = 'cork (built-in)'

type SoundSetting = ConfettiConfig['sound']
/** The sample URL(s) of a sound setting, or undefined for off / the built-in cork. */
const srcOf = (sound: SoundSetting): string | string[] | undefined =>
  typeof sound === 'string' || Array.isArray(sound) ? sound : typeof sound === 'object' ? sound.src : undefined
const srcKey = (sound: SoundSetting) => JSON.stringify([srcOf(sound)].flat())

/** Menu key for a sound setting. */
function soundKey(sound: SoundSetting): string {
  if (!sound) return SOUND_OFF
  if (!srcOf(sound)) return SOUND_POP
  return Object.entries(choices.sounds).find(([, x]) => srcOf(x) && srcKey(x) === srcKey(sound))?.[0] ?? 'custom'
}
const soundFor = (key: string): SoundSetting => (key === SOUND_OFF ? false : key === SOUND_POP ? true : choices.sounds[key])
const volumeOf = (sound: SoundSetting) => (typeof sound === 'object' && !Array.isArray(sound) ? (sound.volume ?? 0.5) : 0.5)
const withVolume = (sound: SoundSetting, volume: number): SoundSetting => {
  const src = srcOf(sound)
  return src ? { src, volume } : { volume }
}

// --- code export --------------------------------------------------------------

const clipCode = (c: CannonClip) =>
  `{ path: '${c.path.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}', viewBox: [${c.viewBox.join(', ')}]${c.fillRule ? `, fillRule: '${c.fillRule}'` : ''} }`

function toCode(cfg: Editable, code: ConfettiConfig | undefined, override?: Override) {
  const d = defaults()
  const lines = ['{']
  const style = override?.$style
  if (style && style in builtinStyles) lines.push(`  ...styles.${style},`)
  else if (style) lines.push(`  // style: '${style}' (shapes from your editor \`styles\`)`)
  if (cfg.anchor && (override?.anchor !== undefined || code?.anchor !== undefined)) lines.push(`  anchor: '${cfg.anchor.replace(/'/g, "\\'")}',`)
  lines.push('  cannons: [')
  for (const c of cfg.cannons) {
    const min = round(minPowerOf(c, cfg.powerVariance), 0.05)
    const clip = c.clip ? `, clip: ${clipCode(c.clip)}` : ''
    lines.push(`    { x: ${fmt(c.x)}, y: ${fmt(c.y)}, angle: ${fmt(c.angle)}, spread: ${fmt(c.spread)}, power: ${fmt(c.power)}, minPower: ${fmt(min)}${clip} },`)
  }
  lines.push('  ],')
  const motions = new Set((cfg.shapes ?? []).map((s) => cfg.motion ?? s.motion))
  for (const { key } of NUM_FIELDS) {
    if (TUMBLE_ONLY.has(key) && !motions.has('tumble')) continue
    if (cfg[key] !== d[key] || code?.[key] !== undefined) lines.push(`  ${key}: ${fmt(cfg[key])},`)
  }
  if (cfg.size[0] !== d.size[0] || cfg.size[1] !== d.size[1] || code?.size)
    lines.push(`  size: [${fmt(cfg.size[0])}, ${fmt(cfg.size[1])}],`)
  if (cfg.motion) lines.push(`  motion: '${cfg.motion}',`)
  if (code?.colors || JSON.stringify(cfg.colors) !== JSON.stringify(d.colors)) lines.push(`  colors: ${JSON.stringify(cfg.colors).replace(/"/g, "'").replace(/,/g, ', ')},`)
  if (cfg.colorWeights?.length) lines.push(`  colorWeights: [${cfg.colors.map((_, j) => fmt(cfg.colorWeights![j] ?? 1)).join(', ')}],`)
  if (override?.sound !== undefined || code?.sound !== undefined)
    lines.push(`  sound: ${JSON.stringify(cfg.sound).replace(/"([a-z]+)":/gi, '$1: ').replace(/"/g, "'").replace(/,(?=\S)/g, ', ')},`)
  const feather = !motions.has('feather') ? [] : FEATHER_FIELDS.filter(({ key }) => cfg.feather[key] !== FEATHER_DEFAULTS[key] || code?.feather?.[key] !== undefined)
  if (feather.length) lines.push(`  feather: { ${feather.map(({ key }) => `${key}: ${fmt(cfg.feather[key])}`).join(', ')} },`)
  lines.push('}')
  return lines.join('\n')
}

// --- component ----------------------------------------------------------------

/**
 * Visual editor for named cannons (`useConfetti(config, { name })`).
 * Mount it in development only:
 *
 * ```tsx
 * {process.env.NODE_ENV === 'development' && <ConfettiEditor />}
 * ```
 */
export function ConfettiEditor(props: ConfettiEditorProps) {
  choices.styles = props.styles ?? {}
  choices.sounds = props.sounds ?? {}
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!document.getElementById('rcc-editor-css')) {
      const style = document.createElement('style')
      style.id = 'rcc-editor-css'
      style.textContent = CSS
      document.head.appendChild(style)
    }
    loadOverrides()
    setReady(true)
    return modalPassThrough()
  }, [])
  return ready ? createPortal(<EditorRoot {...props} />, document.body) : null
}

/**
 * Lets the editor work on top of an open modal. Modal libraries (Radix Dialog,
 * focus traps, scroll locks, click-outside handlers) listen on `document` and
 * treat the editor as "outside": they'd close the modal, pull focus back into it
 * or block the panel's scrolling. Stop those events at <body> when they come
 * from the editor. React's own listener for the editor portal sits on <body>,
 * so the editor itself still gets them.
 */
function modalPassThrough() {
  const body = document.body
  const fromEditor = (e: Event) => {
    const n = e.type === 'focusout' ? (e as FocusEvent).relatedTarget : e.target
    return n instanceof Node && !!document.querySelector('.rcc-root')?.contains(n)
  }
  const stop = (e: Event) => {
    if (fromEditor(e)) e.stopPropagation()
  }
  const types = ['pointerdown', 'mousedown', 'touchstart', 'click', 'focusin', 'focusout', 'wheel', 'touchmove'] as const
  for (const t of types) body.addEventListener(t, stop)
  return () => {
    for (const t of types) body.removeEventListener(t, stop)
  }
}

function matchesHotkey(e: KeyboardEvent, hotkey: string) {
  const parts = hotkey.toLowerCase().split('+')
  const key = parts.pop()!
  const want = (m: string) => parts.includes(m)
  if (e.altKey !== want('alt') || e.shiftKey !== want('shift')) return false
  if (e.ctrlKey !== want('ctrl') || e.metaKey !== (want('meta') || want('cmd'))) return false
  // `code` so ⌥C still matches on macOS (where e.key is "ç").
  return e.code.toLowerCase() === (key.length === 1 ? `key${key}` : key) || e.key.toLowerCase() === key
}

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

function EditorRoot({ hotkey = 'alt+c', defaultOpen = false, launcher = true }: Omit<ConfettiEditorProps, 'styles' | 'sounds'>) {
  const reg = registry()
  useSyncExternalStore(reg.subscribe, reg.getVersion, reg.getVersion)
  const [open, setOpen] = usePersisted('open', defaultOpen, 'session')
  const [autoFire, setAutoFire] = usePersisted('autofire', true)
  const [left, setLeft] = usePersisted('left', false)
  const [selected, setSelected] = useState<string>()

  const names = [...reg.entries.keys()]
  const name = selected && reg.entries.has(selected) ? selected : names[0]
  const entry = name ? reg.entries.get(name) : undefined

  const fireSelected = useCallback(() => void entry?.fire(), [entry])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (matchesHotkey(e, hotkey)) {
        e.preventDefault()
        setOpen(!open)
      } else if (open && !isTyping(e.target) && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'f') {
        fireSelected()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [hotkey, open, setOpen, fireSelected])

  return (
    <div className="rcc-root">
      {open ? (
        <>
          {entry && name && <Stage key={name} name={name} entry={entry} autoFire={autoFire} />}
          <Panel
            names={names}
            name={name}
            entry={entry}
            onSelect={setSelected}
            onClose={() => setOpen(false)}
            onFire={fireSelected}
            autoFire={autoFire}
            setAutoFire={setAutoFire}
            left={left}
            setLeft={setLeft}
            hotkey={hotkey}
          />
        </>
      ) : (
        launcher && (
          <button className="rcc-launcher" title={`Confetti editor (${hotkey})`} onClick={() => setOpen(true)}>
            🎉
          </button>
        )
      )}
    </div>
  )
}

/** Effective config of an entry plus a patch function. */
function useEditable(name: string, entry: RegistryEntry) {
  const reg = registry()
  const code = entry.config()
  const override = withCodeClips(reg.overrides.get(name), code) as Override | undefined
  const base = resolveConfig(code)
  const cfg = resolveConfig(code, override)
  const update = (patch: Partial<Editable> & { $style?: string; anchor?: string }) => saveOverride(name, { ...override, ...patch })
  return { code, base, cfg, override, update }
}

// Selected cannon index lives outside both Stage and Panel so they stay in sync.
const selection = {
  index: 0,
  listeners: new Set<() => void>(),
  set(i: number) {
    this.index = i
    this.listeners.forEach((l) => l())
  },
  subscribe(fn: () => void) {
    selection.listeners.add(fn)
    return () => void selection.listeners.delete(fn)
  },
  get: () => selection.index,
}
const useSelection = () => useSyncExternalStore(selection.subscribe, selection.get, selection.get)

// --- on-screen handles ----------------------------------------------------------

type Box = { left: number; top: number; width: number; height: number; vw: number; vh: number; isViewport: boolean }

/** The anchor in effect: the config's selector (from code or an Attach) wins over the hook's. */
const effectiveAnchor = (cfg: { anchor?: string }, entry: RegistryEntry): Anchor => cfg.anchor ?? entry.anchor

function useAnchorBox(anchor: Anchor): Box {
  const [box, setBox] = useState<Box>(() => measure(anchor))
  useEffect(() => {
    let raf = 0
    const loop = () => {
      const next = measure(anchor)
      setBox((prev) =>
        prev.left === next.left &&
        prev.top === next.top &&
        prev.width === next.width &&
        prev.height === next.height &&
        prev.vw === next.vw &&
        prev.vh === next.vh
          ? prev
          : next,
      )
      raf = requestAnimationFrame(loop)
    }
    loop()
    return () => cancelAnimationFrame(raf)
  }, [anchor])
  return box
}

function measure(anchor: Anchor): Box {
  const a = anchorTarget(anchor)
  const r = anchorRect(anchor)
  return {
    left: r.left,
    top: r.top,
    width: r.width,
    height: r.height,
    vw: window.innerWidth,
    vh: window.innerHeight,
    isViewport: !a,
  }
}

const toPoints = (p: PreviewPath) => p.points.map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' ')

type DragKind = { kind: 'move' } | { kind: 'tip' } | { kind: 'min' } | { kind: 'spread'; side: 1 | -1 }

function Stage({ name, entry, autoFire }: { name: string; entry: RegistryEntry; autoFire: boolean }) {
  const { cfg, code, override, update } = useEditable(name, entry)
  const box = useAnchorBox(effectiveAnchor(cfg, entry))
  const current = useSelection()
  const drag = useRef<(DragKind & { i: number }) | null>(null)

  const origin = (c: Cannon) => ({ x: box.left + c.x * box.width, y: box.top + c.y * box.height })

  const setCannon = (i: number, patch: Partial<Cannon>) =>
    update({ cannons: cfg.cannons.map((c, j) => (j === i ? { ...c, ...patch } : c)) })

  const down = (i: number, kind: DragKind) => (e: ReactPointerEvent<SVGElement>) => {
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { ...kind, i }
    selection.set(i)
  }

  const move = (e: ReactPointerEvent<SVGElement>) => {
    const d = drag.current
    if (!d) return
    const c = cfg.cannons[d.i]
    if (!c) return
    if (d.kind === 'move') {
      let x = (e.clientX - box.left) / box.width
      let y = (e.clientY - box.top) / box.height
      if (e.shiftKey) {
        x = Math.round(x * 20) / 20
        y = Math.round(y * 20) / 20
      }
      const lo = box.isViewport ? 0 : -2
      const hi = box.isViewport ? 1 : 3
      setCannon(d.i, { x: round(clamp(x, lo, hi)), y: round(clamp(y, lo, hi)) })
      return
    }
    const o = origin(c)
    const dx = e.clientX - o.x
    const dy = e.clientY - o.y
    let angle = Math.atan2(dx, -dy) / DEG
    if (d.kind === 'tip') {
      if (e.shiftKey) angle = Math.round(angle / 15) * 15
      const power = round(clamp(Math.hypot(dx, dy) / PX_PER_POWER, 0, 20), 0.05)
      // Keep the slowest pieces at the same speed unless max drops below it.
      const minPower = Math.min(power, minPowerOf(c, cfg.powerVariance))
      setCannon(d.i, { angle: round(angle, 0.5), power, minPower: round(minPower, 0.05) })
    } else if (d.kind === 'min') {
      // Distance along the aim line, so the angle never changes here.
      const along = dx * dir(c.angle).x + dy * dir(c.angle).y
      setCannon(d.i, { minPower: round(clamp(along / PX_PER_POWER, 0, c.power), 0.05) })
    } else {
      let diff = (((angle - c.angle) % 360) + 540) % 360 - 180
      diff *= d.side
      setCannon(d.i, { spread: round(clamp(diff * 2, 0, 360), 1) })
    }
  }

  const up = () => {
    if (!drag.current) return
    drag.current = null
    if (autoFire) void entry.fire()
  }

  const handlers = { onPointerMove: move, onPointerUp: up, onPointerCancel: up }
  const merged = mergeConfig(code, override)

  return (
    <svg className="rcc-svg">
      {!box.isViewport && (
        <rect
          x={box.left}
          y={box.top}
          width={box.width}
          height={box.height}
          fill="none"
          stroke="rgba(255,212,59,0.8)"
          strokeDasharray="4 4"
          rx={4}
        />
      )}
      {cfg.cannons.map((c, i) => {
        const o = origin(c)
        const L = Math.max(36, c.power * PX_PER_POWER)
        const tip = { x: o.x + dir(c.angle).x * c.power * PX_PER_POWER, y: o.y + dir(c.angle).y * c.power * PX_PER_POWER }
        const a1 = c.angle - c.spread / 2
        const a2 = c.angle + c.spread / 2
        const p1 = { x: o.x + dir(a1).x * L, y: o.y + dir(a1).y * L }
        const p2 = { x: o.x + dir(a2).x * L, y: o.y + dir(a2).y * L }
        const k1 = { x: o.x + dir(a1).x * L * 0.72, y: o.y + dir(a1).y * L * 0.72 }
        const k2 = { x: o.x + dir(a2).x * L * 0.72, y: o.y + dir(a2).y * L * 0.72 }
        const wedge =
          c.spread >= 359.5
            ? `M ${o.x - L} ${o.y} a ${L} ${L} 0 1 0 ${2 * L} 0 a ${L} ${L} 0 1 0 ${-2 * L} 0`
            : `M ${o.x} ${o.y} L ${p1.x} ${p1.y} A ${L} ${L} 0 ${c.spread > 180 ? 1 : 0} 1 ${p2.x} ${p2.y} Z`
        const active = i === current
        const minP = minPowerOf(c, cfg.powerVariance)
        const lo = c.power > 0 ? minP / c.power : 1
        const minTip = { x: o.x + dir(c.angle).x * minP * PX_PER_POWER, y: o.y + dir(c.angle).y * minP * PX_PER_POWER }
        // Same simulation as the real thing, minus randomness and air currents.
        const paths = active ? engine().preview(merged, c, o, lo < 0.98 ? [1, lo] : [1]) : []
        const edges = active
          ? [a1, a2].flatMap((a) => engine().preview({ ...merged, shapes: cfg.shapes.slice(0, 1) }, { ...c, angle: a }, o, [1]))
          : []
        const vb = c.clip && !box.isViewport ? clipViewBox(c.clip) : null
        return (
          <g key={i} opacity={active ? 1 : 0.55}>
            {vb && (
              <path
                d={c.clip!.path}
                transform={`translate(${box.left} ${box.top}) scale(${box.width / vb[2]} ${box.height / vb[3]}) translate(${-vb[0]} ${-vb[1]})`}
                fillRule={c.clip!.fillRule ?? 'nonzero'}
                fill="rgba(255,255,255,0.1)"
                stroke="rgba(255,255,255,0.75)"
                strokeDasharray="3 3"
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              >
                <title>Clip: pieces are hidden inside this shape</title>
              </path>
            )}
            {paths.map((p, j) => (
              <polyline
                key={j}
                points={toPoints(p)}
                fill="none"
                stroke={p.kind === 'feather' ? `rgba(196,181,253,${p.power === 1 ? 0.95 : 0.5})` : `rgba(255,212,59,${p.power === 1 ? 0.9 : 0.45})`}
                strokeWidth={1.5}
                strokeDasharray="2 5"
                strokeLinecap="round"
              />
            ))}
            {edges.map((p, j) => (
              <polyline
                key={`e${j}`}
                points={toPoints(p)}
                fill="none"
                stroke="rgba(255,255,255,0.35)"
                strokeWidth={1}
                strokeDasharray="1 6"
                strokeLinecap="round"
              />
            ))}
            <path d={wedge} fill="rgba(255,212,59,0.14)" stroke="rgba(255,212,59,0.6)" strokeWidth={1} />
            <line x1={o.x} y1={o.y} x2={tip.x} y2={tip.y} stroke="var(--rcc-handle)" strokeWidth={2} />
            {/* spread knobs */}
            {(
              [
                [k1, -1],
                [k2, 1],
              ] as const
            ).map(([k, side]) => (
              <circle
                key={side}
                className="rcc-hit"
                cx={k.x}
                cy={k.y}
                r={6}
                fill="var(--rcc-accent)"
                stroke="rgba(0,0,0,0.5)"
                onPointerDown={down(i, { kind: 'spread', side })}
                {...handlers}
              >
                <title>Spread {fmt(c.spread)}° (drag)</title>
              </circle>
            ))}
            {/* min power: slowest pieces */}
            <circle
              className="rcc-hit"
              cx={minTip.x}
              cy={minTip.y}
              r={6}
              fill="rgba(16,18,28,0.9)"
              stroke="var(--rcc-handle)"
              strokeWidth={2}
              onPointerDown={down(i, { kind: 'min' })}
              {...handlers}
            >
              <title>Min power {fmt(minP)}: slowest pieces (drag along the aim)</title>
            </circle>
            {/* tip: angle + max power */}
            <circle
              className="rcc-hit"
              cx={tip.x}
              cy={tip.y}
              r={8}
              fill="var(--rcc-handle)"
              stroke="rgba(0,0,0,0.5)"
              onPointerDown={down(i, { kind: 'tip' })}
              {...handlers}
            >
              <title>Angle {fmt(c.angle)}°, max power {fmt(c.power)} (drag, shift snaps 15°)</title>
            </circle>
            {/* body: position */}
            <g className="rcc-hit" onPointerDown={down(i, { kind: 'move' })} {...handlers}>
              <circle cx={o.x} cy={o.y} r={13} fill="rgba(16,18,28,0.9)" stroke={active ? 'var(--rcc-accent)' : 'white'} strokeWidth={2} />
              <text x={o.x} y={o.y} fill="white" fontSize={11} fontWeight={700} textAnchor="middle" dominantBaseline="central">
                {i + 1}
              </text>
              <title>Cannon {i + 1}: drag to move (shift snaps)</title>
            </g>
          </g>
        )
      })}
    </svg>
  )
}

// --- attach picker ---------------------------------------------------------------

const cssEscape = (v: string) => window.CSS.escape(v)
const unique = (sel: string) => {
  try {
    return document.querySelectorAll(sel).length === 1
  } catch {
    return false
  }
}
// Generated ids/classes change between renders or builds: React useId (`:r1:`),
// Radix/Headless UI ids, styled-components / CSS-module / emotion hashes.
const stableId = (id: string) => !!id && !/[:]|^(radix|headlessui|react|mui)-|\d{3,}/i.test(id)
const stableClass = (c: string) => /^[a-z][a-z0-9_-]*$/.test(c) && !/^(sc-|css-|jsx-|emotion-)/.test(c) && !/\d{3,}/.test(c)
const ATTRS = ['data-confetti', 'data-testid', 'data-test', 'data-cy', 'aria-label']

/** A selector for this element on its own, if it has something stable to go by. */
function ownSelector(el: Element): string | undefined {
  const tag = el.tagName.toLowerCase()
  if (stableId(el.id) && unique(`#${cssEscape(el.id)}`)) return `#${cssEscape(el.id)}`
  for (const attr of ATTRS) {
    const v = el.getAttribute(attr)
    if (v && unique(`${tag}[${attr}="${cssEscape(v)}"]`)) return `${tag}[${attr}="${cssEscape(v)}"]`
  }
  const role = el.getAttribute('role')
  if (role && unique(`[role="${role}"]`)) return `[role="${role}"]`
  const cls = [...el.classList].filter(stableClass).map((c) => `.${cssEscape(c)}`).join('')
  if (cls && unique(tag + cls)) return tag + cls
  return undefined
}

/** Shortest readable selector that matches only `el`. */
function selectorFor(el: Element): string {
  const parts: string[] = []
  for (let node: Element | null = el; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
    const own = ownSelector(node)
    if (own) {
      parts.unshift(own)
      return parts.join(' > ')
    }
    const tag = node.tagName.toLowerCase()
    const same = node.parentElement ? [...node.parentElement.children].filter((c) => c.tagName === node!.tagName) : []
    parts.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(node) + 1})` : tag)
    if (unique(parts.join(' > '))) return parts.join(' > ')
  }
  return ['body', ...parts].join(' > ')
}

/** Click-to-pick overlay. ↑/↓ walk to the parent/child, Esc cancels. */
function Picker({ onPick, onCancel }: { onPick: (el: Element) => void; onCancel: () => void }) {
  const [deepest, setDeepest] = useState<Element>()
  const [up, setUp] = useState(0)
  let target = deepest
  for (let i = 0; i < up && target?.parentElement && target.parentElement !== document.body; i++) target = target.parentElement
  const r = target?.getBoundingClientRect()

  const at = (x: number, y: number) =>
    document
      .elementsFromPoint(x, y)
      .find((n) => !n.closest('.rcc-root') && n !== document.body && n !== document.documentElement && !(n as HTMLElement).dataset?.confettiCannon)

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
      else if (e.key === 'ArrowUp') setUp((u) => u + 1)
      else if (e.key === 'ArrowDown') setUp((u) => Math.max(0, u - 1))
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [onCancel])

  return (
    <div
      className="rcc-picker"
      onPointerMove={(e) => {
        const el = at(e.clientX, e.clientY)
        if (el !== deepest) {
          setDeepest(el)
          setUp(0)
        }
      }}
      onPointerDown={(e) => {
        e.preventDefault()
        e.stopPropagation()
        if (target) onPick(target)
      }}
      onContextMenu={(e) => (e.preventDefault(), onCancel())}
    >
      {target && r && (
        <div className="rcc-pick-box" style={{ left: r.left, top: r.top, width: r.width, height: r.height }}>
          <span className="rcc-pick-label">
            {selectorFor(target)} · {Math.round(r.width)}×{Math.round(r.height)}
          </span>
        </div>
      )}
      <div className="rcc-pick-hint">Click an element to attach the cannons · ↑ parent · ↓ child · Esc cancels</div>
    </div>
  )
}

// --- panel ----------------------------------------------------------------------

// --- colours -------------------------------------------------------------------

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i
const hex6 = (c: string) => (c.length === 4 ? `#${[...c.slice(1)].map((ch) => ch + ch).join('')}` : c).toLowerCase()
const firstPaint = (c: ColorSpec): Paint => (Array.isArray(c) ? c[0] : c)
const swatchCss = (c: ColorSpec) => {
  const p = firstPaint(c)
  return typeof p === 'string' ? p : `linear-gradient(${90 + (p.angle ?? 0)}deg, ${p.gradient.join(', ')})`
}
const NEW_COLORS = ['#ff8a3d', '#3ddc84', '#ff5fa2', '#7c5cff', '#2ec5ff', '#ffe066']

/** Palette editor: each colour gets a weight; its share is weight ÷ total (6, 3, 1 → 60%, 30%, 10%). */
function Colors({ cfg, update, commit, changed }: { cfg: Editable; update: (p: Partial<Editable>) => void; commit: () => void; changed: boolean }) {
  const colors = cfg.colors
  const weights = colors.map((_, j) => Math.max(0, cfg.colorWeights?.[j] ?? 1))
  const total = weights.reduce((a, b) => a + b, 0)
  const share = (w: number) => (total > 0 ? `${round((w / total) * 100, 0.1)}%` : '–')

  const setWeight = (j: number, w: number) => update({ colorWeights: weights.map((x, k) => (k === j ? Math.max(0, w) : x)) })
  const setColor = (j: number, c: string) => update({ colors: colors.map((x, k) => (k === j ? c : x)) })
  const remove = (j: number) =>
    update({ colors: colors.filter((_, k) => k !== j), colorWeights: cfg.colorWeights && weights.filter((_, k) => k !== j) })
  const add = () => {
    const used = new Set(colors.map((c) => (typeof c === 'string' ? c.toLowerCase() : '')))
    const c = NEW_COLORS.find((x) => !used.has(x)) ?? '#ffffff'
    update({ colors: [...colors, c], colorWeights: cfg.colorWeights && [...weights, 1] })
  }

  return (
    <div className="rcc-section">
      <div className="rcc-row">
        <span className={`rcc-label rcc-grow${changed ? ' rcc-changed' : ''}`} title="Each colour's share is its weight ÷ the total">
          Colours · weight
        </span>
        <button className="rcc-btn" title="Same weight for every colour" disabled={!cfg.colorWeights} onClick={() => (update({ colorWeights: undefined }), commit())}>
          Even
        </button>
        <button className="rcc-btn rcc-icon" title="Add colour" onClick={() => (add(), commit())}>
          ＋
        </button>
      </div>
      {colors.map((c, j) => {
        const p = firstPaint(c)
        const editable = typeof p === 'string' && HEX.test(p) && !Array.isArray(c)
        return (
          <div key={j} className="rcc-row rcc-color">
            {editable ? (
              <input
                type="color"
                className="rcc-swatch"
                value={hex6(p as string)}
                onChange={(e) => setColor(j, e.target.value)}
                onBlur={commit}
                title="Pick a colour"
              />
            ) : (
              <span className="rcc-swatch" style={{ background: swatchCss(c) }} title="Gradient / layered colour (edit in code)" />
            )}
            <span className="rcc-note rcc-hex rcc-grow">{typeof p === 'string' ? p : 'gradient'}</span>
            <NumberInput value={weights[j]} step={1} onChange={(v) => setWeight(j, v)} onCommit={commit} />
            <span className="rcc-note rcc-share">{share(weights[j])}</span>
            <button className="rcc-btn rcc-icon" title="Remove colour" disabled={colors.length <= 1} onClick={() => (remove(j), commit())}>
              ✕
            </button>
          </div>
        )
      })}
    </div>
  )
}

function NumberInput({ value, step, onChange, onCommit }: { value: number; step: number; onChange: (v: number) => void; onCommit: () => void }) {
  const [draft, setDraft] = useState<string>()
  return (
    <input
      type="number"
      step={step}
      value={draft ?? fmt(value)}
      onFocus={() => setDraft(fmt(value))}
      onChange={(e) => {
        setDraft(e.target.value)
        const v = parseFloat(e.target.value)
        if (!Number.isNaN(v)) onChange(v)
      }}
      onBlur={() => {
        setDraft(undefined)
        onCommit()
      }}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  )
}

function Field(props: {
  label: string
  title?: string
  value: number
  min: number
  max: number
  step: number
  changed: boolean
  onChange: (v: number) => void
  onCommit: () => void
}) {
  const { label, title, value, min, max, step, changed, onChange, onCommit } = props
  return (
    <label className={`rcc-field${changed ? ' rcc-changed' : ''}`} title={[title, changed && 'Changed from the value in code'].filter(Boolean).join(' · ') || undefined}>
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={Math.max(max, value)}
        step={step}
        value={value}
        onChange={(e) => onChange(round(+e.target.value, step))}
        onPointerUp={onCommit}
        onKeyUp={onCommit}
      />
      <NumberInput value={value} step={step} onChange={onChange} onCommit={onCommit} />
    </label>
  )
}

function Panel(props: {
  names: string[]
  name: string | undefined
  entry: RegistryEntry | undefined
  onSelect: (n: string) => void
  onClose: () => void
  onFire: () => void
  autoFire: boolean
  setAutoFire: (v: boolean) => void
  left: boolean
  setLeft: (v: boolean) => void
  hotkey: string
}) {
  const { names, name, entry, onSelect, onClose, onFire, autoFire, setAutoFire, left, setLeft, hotkey } = props
  return (
    <div className={`rcc-panel${left ? ' rcc-left' : ''}`}>
      <div className="rcc-section">
        <div className="rcc-row">
          <span className="rcc-title rcc-grow">🎉 Confetti</span>
          <button className="rcc-btn rcc-icon" title="Move panel to the other side" onClick={() => setLeft(!left)}>
            ⇄
          </button>
          <button className="rcc-btn rcc-icon" title={`Close (${hotkey})`} onClick={onClose}>
            ✕
          </button>
        </div>
        {names.length > 1 && (
          <select className="rcc-select" value={name} onChange={(e) => onSelect(e.target.value)}>
            {names.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        )}
        {names.length === 1 && <span className="rcc-note">Editing “{name}”</span>}
      </div>
      {entry && name ? (
        <EntryControls key={name} name={name} entry={entry} onFire={onFire} autoFire={autoFire} setAutoFire={setAutoFire} />
      ) : (
        <div className="rcc-section rcc-note">
          No named cannons on this page. Give one a name to edit it:
          <code>useConfetti(config, {'{'} name: 'celebrate' {'}'})</code>
        </div>
      )}
    </div>
  )
}

function EntryControls({
  name,
  entry,
  onFire,
  autoFire,
  setAutoFire,
}: {
  name: string
  entry: RegistryEntry
  onFire: () => void
  autoFire: boolean
  setAutoFire: (v: boolean) => void
}) {
  const { code, base, cfg, override, update } = useEditable(name, entry)
  const hasFeather = cfg.shapes.some((s) => (cfg.motion ?? s.motion) === 'feather')
  const hasTumble = cfg.shapes.some((s) => (cfg.motion ?? s.motion) !== 'feather')
  const selected = useSelection()
  const i = clamp(selected, 0, Math.max(0, cfg.cannons.length - 1))
  const cannon = cfg.cannons[i] as Cannon | undefined
  const baseCannon = base.cannons[i] as Cannon | undefined
  const [copied, setCopied] = useState<'ok' | string | undefined>()
  const commit = () => autoFire && onFire()

  const setCannons = (cannons: Cannon[], select = i) => {
    update({ cannons })
    selection.set(select)
  }
  const anchor = effectiveAnchor(cfg, entry)
  const anchorEl = anchorTarget(anchor)
  const anchorLabel =
    typeof cfg.anchor === 'string'
      ? cfg.anchor
      : anchorEl instanceof Element
        ? `${anchorEl.tagName.toLowerCase()}${anchorEl.id ? `#${anchorEl.id}` : ''}${anchorEl.classList[0] ? `.${anchorEl.classList[0]}` : ''}`
        : 'viewport'
  const [picking, setPicking] = useState(false)

  /** Re-anchor, keeping every cannon where it is on screen. */
  const reanchor = (next: string) => {
    const from = anchorRect(anchor)
    const to = anchorRect(next)
    const cannons = cfg.cannons.map((c) => ({
      ...c,
      x: round((from.left + c.x * from.width - to.left) / (to.width || 1)),
      y: round((from.top + c.y * from.height - to.top) / (to.height || 1)),
    }))
    update({ anchor: next, cannons })
  }

  const copy = async () => {
    const text = toCode(cfg, code, override as Override | undefined)
    try {
      await navigator.clipboard.writeText(text)
      setCopied('ok')
      setTimeout(() => setCopied(undefined), 1500)
    } catch {
      setCopied(text)
    }
  }

  return (
    <>
      <div className="rcc-section">
        <div className="rcc-row">
          <span className="rcc-label rcc-grow" title={`Positions are relative to ${anchorLabel}`}>
            Cannons · {anchorLabel}
          </span>
          {anchorEl instanceof Element && (
            <button className="rcc-btn" title="Make positions relative to the whole viewport" onClick={() => reanchor('viewport')}>
              Detach
            </button>
          )}
          <button className="rcc-btn" title="Pick an element on the page to attach these cannons to" onClick={() => setPicking(true)}>
            📍 Attach
          </button>
          {picking &&
            createPortal(
              <Picker
                onPick={(el) => {
                  setPicking(false)
                  reanchor(selectorFor(el))
                  commit()
                }}
                onCancel={() => setPicking(false)}
              />,
              document.querySelector('.rcc-root') ?? document.body,
            )}
        </div>
        <div className="rcc-row">
          {cfg.cannons.map((_, j) => (
            <button key={j} className={`rcc-btn rcc-icon${j === i ? ' rcc-on' : ''}`} onClick={() => selection.set(j)}>
              {j + 1}
            </button>
          ))}
          <span className="rcc-grow" />
          <button
            className="rcc-btn rcc-icon"
            title="Add cannon"
            onClick={() => setCannons([...cfg.cannons, { x: 0.5, y: 0.5, angle: 0, spread: 50, power: 3 }], cfg.cannons.length)}
          >
            ＋
          </button>
          <button
            className="rcc-btn"
            title="Add a mirrored copy of this cannon"
            disabled={!cannon}
            onClick={() =>
              cannon &&
              setCannons([...cfg.cannons, { ...cannon, x: round(1 - cannon.x), angle: -cannon.angle }], cfg.cannons.length)
            }
          >
            Mirror
          </button>
          <button
            className="rcc-btn rcc-icon"
            title="Delete cannon"
            disabled={cfg.cannons.length <= 1}
            onClick={() => setCannons(cfg.cannons.filter((_, j) => j !== i), Math.max(0, i - 1))}
          >
            🗑
          </button>
        </div>
        {cannon &&
          CANNON_FIELDS.map((f) => {
            // minPower may be implicit (from powerVariance); show what it really is.
            const get = (c: Cannon) => (f.key === 'minPower' ? minPowerOf(c, cfg.powerVariance) : (c[f.key] as number))
            const set = (c: Cannon, v: number): Cannon =>
              f.key === 'power'
                ? { ...c, power: v, minPower: Math.min(v, minPowerOf(c, cfg.powerVariance)) }
                : f.key === 'minPower'
                  ? { ...c, minPower: Math.min(v, c.power) }
                  : { ...c, [f.key]: v }
            return (
              <Field
                key={f.key}
                label={f.label} min={f.min} max={f.max} step={f.step}
                value={get(cannon)}
                changed={!baseCannon || get(baseCannon) !== get(cannon)}
                onChange={(v) => update({ cannons: cfg.cannons.map((c, j) => (j === i ? set(c, v) : c)) })}
                onCommit={commit}
              />
            )
          })}
        <span className="rcc-note">Drag the handles on the page. Shift snaps.</span>
      </div>

      <div className="rcc-section">
        <span className="rcc-label">Pieces</span>
        <div className="rcc-row" title="Physics preset: sets motion, gravity, drag, flutter, spin and feather settings">
          <span className="rcc-note rcc-grow">Physics</span>
          <select
            className="rcc-select"
            value={physicsMatch(cfg)}
            onChange={(e) => {
              const p = physics[e.target.value as PhysicsName]
              if (!p) return
              update({ motion: p.motion, gravity: p.gravity, drag: p.drag, flutter: p.flutter, spin: p.spin, feather: { ...p.feather } })
              if (autoFire) onFire()
            }}
          >
            <option value="" disabled>
              {cfg.motion ? 'Custom' : 'From shapes'}
            </option>
            {(Object.keys(physics) as PhysicsName[]).map((k) => (
              <option key={k} value={k}>
                {PHYSICS_LABELS[k]}
              </option>
            ))}
          </select>
        </div>
        <div className="rcc-row" title="Look: shapes, colours and size (built-in presets plus any passed to the editor)">
          <span className="rcc-note rcc-grow">Style</span>
          <select
            className="rcc-select"
            value={(override as Override | undefined)?.$style ?? ''}
            onChange={(e) => {
              const key = e.target.value
              const st = allStyles()[key]
              if (!key || !st) update({ $style: undefined, shapes: undefined, colors: undefined, colorWeights: undefined, size: undefined })
              else update({ $style: key, shapes: st.shapes, colors: st.colors ?? DEFAULT_COLORS, colorWeights: undefined, size: st.size ?? defaults().size })
              if (autoFire) onFire()
            }}
          >
            <option value="">{styleMatch(base) ? `Code (${styleMatch(base)})` : 'From code'}</option>
            {Object.keys(allStyles()).map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </div>
        <div className="rcc-row" title="Sound on fire (built-in cork, off, or sounds passed to the editor)">
          <span className="rcc-note rcc-grow">Sound</span>
          <select
            className="rcc-select"
            value={override?.sound !== undefined ? soundKey(override.sound) : ''}
            onChange={(e) => {
              const key = e.target.value
              update({ sound: key ? soundFor(key) : undefined })
              if (autoFire) onFire()
            }}
          >
            <option value="">Code ({soundKey(base.sound)})</option>
            {[SOUND_OFF, SOUND_POP, ...Object.keys(choices.sounds)].map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
            {soundKey(cfg.sound) === 'custom' && (
              <option value="custom" disabled>
                custom
              </option>
            )}
          </select>
        </div>
        {!!cfg.sound && (
          <Field
            label="Volume"
            min={0}
            max={1}
            step={0.05}
            value={volumeOf(cfg.sound)}
            changed={volumeOf(cfg.sound) !== volumeOf(base.sound)}
            onChange={(v) => update({ sound: withVolume(cfg.sound, v) })}
            onCommit={commit}
          />
        )}
        {NUM_FIELDS.slice(0, 3).map((f) => (
          <Field key={f.key} label={f.label} min={f.min} max={f.max} step={f.step} value={cfg[f.key]} changed={cfg[f.key] !== base[f.key]} onChange={(v) => update({ [f.key]: v })} onCommit={commit} />
        ))}
        <Field
          label="Size min"
          min={1}
          max={80}
          step={1}
          value={cfg.size[0]}
          changed={cfg.size[0] !== base.size[0]}
          onChange={(v) => update({ size: [v, Math.max(v, cfg.size[1])] })}
          onCommit={commit}
        />
        <Field
          label="Size max"
          min={1}
          max={80}
          step={1}
          value={cfg.size[1]}
          changed={cfg.size[1] !== base.size[1]}
          onChange={(v) => update({ size: [Math.min(v, cfg.size[0]), v] })}
          onCommit={commit}
        />
      </div>

      <Colors cfg={cfg} update={update} commit={commit} changed={JSON.stringify([cfg.colors, cfg.colorWeights]) !== JSON.stringify([base.colors, base.colorWeights])} />

      <div className="rcc-section">
        <span className="rcc-label">Physics</span>
        {NUM_FIELDS.slice(3)
          .filter((f) => hasTumble || !TUMBLE_ONLY.has(f.key))
          .map((f) => (
            <Field key={f.key} label={f.label} min={f.min} max={f.max} step={f.step} value={cfg[f.key]} changed={cfg[f.key] !== base[f.key]} onChange={(v) => update({ [f.key]: v })} onCommit={commit} />
          ))}
      </div>

      {hasFeather && (
        <div className="rcc-section">
          <span className="rcc-label">Feather</span>
          {FEATHER_FIELDS.map((f) => (
            <Field
              key={f.key}
              label={f.label}
              title={f.hint}
              min={f.min}
              max={f.max}
              step={f.step}
              value={cfg.feather[f.key]}
              changed={cfg.feather[f.key] !== base.feather[f.key]}
              onChange={(v) => update({ feather: { ...cfg.feather, [f.key]: v } })}
              onCommit={commit}
            />
          ))}
          <span className="rcc-note">Purple dotted line = a typical feather's path (no air currents).</span>
        </div>
      )}

      <div className="rcc-section">
        <div className="rcc-row">
          <button className="rcc-btn rcc-primary rcc-grow" onClick={onFire}>
            Fire (F)
          </button>
          <button className="rcc-btn" onClick={() => engine().clear()}>
            Clear
          </button>
          <button className="rcc-btn" onClick={copy}>
            {copied === 'ok' ? 'Copied!' : 'Copy config'}
          </button>
        </div>
        <div className="rcc-row">
          <label className="rcc-toggle rcc-grow">
            <input type="checkbox" checked={autoFire} onChange={(e) => setAutoFire(e.target.checked)} />
            Fire after each change
          </label>
          {override && (
            <>
              <span className="rcc-badge">edited</span>
              <button className="rcc-btn" title="Back to the config in code" onClick={() => saveOverride(name, undefined)}>
                Reset
              </button>
            </>
          )}
        </div>
        {copied && copied !== 'ok' && <textarea className="rcc-copy-fallback" readOnly value={copied} onFocus={(e) => e.target.select()} />}
        {override && (
          <span className="rcc-note">Edits live in this browser only. Copy the config into your code to keep them.</span>
        )}
      </div>
    </>
  )
}
