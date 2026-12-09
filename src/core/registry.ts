import { Engine } from './engine'
import type { Anchor, ConfettiConfig } from './types'

/**
 * Named cannons register here so the editor can find them. Overrides are only
 * ever written by the editor (from localStorage), so production builds without
 * the editor never apply them.
 */
export interface RegistryEntry {
  name: string
  /** The config from code (latest render). */
  config: () => ConfettiConfig | undefined
  anchor: Anchor
  fire: (override?: ConfettiConfig) => Promise<void>
}

class Registry {
  entries = new Map<string, RegistryEntry>()
  overrides = new Map<string, ConfettiConfig>()
  version = 0
  private listeners = new Set<() => void>()

  register(entry: RegistryEntry) {
    this.entries.set(entry.name, entry)
    this.emit()
    return () => {
      if (this.entries.get(entry.name) === entry) {
        this.entries.delete(entry.name)
        this.emit()
      }
    }
  }

  setOverride(name: string, override: ConfettiConfig | undefined) {
    if (override) this.overrides.set(name, override)
    else this.overrides.delete(name)
    this.emit()
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }

  getVersion = () => this.version

  emit() {
    this.version++
    for (const fn of this.listeners) fn()
  }
}

// Shared through globalThis so HMR, duplicate bundles and the separate
// `/editor` entry all talk to the same canvas and registry.
const KEY = Symbol.for('react-confetti-cannon')
type Globals = { engine: Engine; registry: Registry }
const g = globalThis as typeof globalThis & { [KEY]?: Globals }

export const globals = (): Globals => (g[KEY] ??= { engine: new Engine(), registry: new Registry() })
export const engine = () => globals().engine
export const registry = () => globals().registry

/** Shallow merge that ignores `undefined`, so `{ burst: undefined }` doesn't wipe a value. */
export const mergeConfig = (...layers: (ConfettiConfig | undefined)[]): ConfettiConfig => {
  const out: Record<string, unknown> = {}
  for (const layer of layers) {
    if (!layer) continue
    for (const [k, v] of Object.entries(layer)) {
      if (v === undefined) continue
      // `feather` is the one nested object; merge it so partial overrides keep the rest.
      out[k] = k === 'feather' && out.feather ? { ...(out.feather as object), ...v } : v
    }
  }
  return out as ConfettiConfig
}
