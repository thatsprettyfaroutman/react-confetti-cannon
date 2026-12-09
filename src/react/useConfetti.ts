import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { engine, mergeConfig, registry } from '../core/registry'
import type { Anchor, ConfettiConfig } from '../core/types'

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

export interface UseConfettiOptions {
  /**
   * Makes this cannon show up in `<ConfettiEditor />`. Edits made there are
   * applied to this hook while the editor is mounted.
   */
  name?: string
  /** Position cannons relative to this element instead of the viewport. */
  anchor?: RefObject<Element | null> | Anchor
}

const isRef = (a: unknown): a is RefObject<Element | null> =>
  typeof a === 'object' && a !== null && 'current' in a && !(a instanceof Element)

export function resolveAnchor(a: UseConfettiOptions['anchor']): Anchor {
  return isRef(a) ? a.current : a
}

/**
 * ```tsx
 * const { fire } = useConfetti({ cannons: [...], shapes: [rect(), circle()] })
 * <button onClick={() => fire()}>Celebrate</button>
 * ```
 * The config can be an inline object; `fire` is stable and nothing re-runs per render.
 */
export function useConfetti(config?: ConfettiConfig, options: UseConfettiOptions = {}) {
  const latest = useRef({ config, options })
  useIsoLayoutEffect(() => {
    latest.current = { config, options }
  })

  const fire = useCallback((override?: ConfettiConfig) => {
    const { config, options } = latest.current
    const edited = options.name ? registry().overrides.get(options.name) : undefined
    return engine().fire(mergeConfig(config, edited, override), { anchor: resolveAnchor(options.anchor) })
  }, [])

  const { name } = options
  useEffect(() => {
    if (!name) return
    return registry().register({
      name,
      config: () => latest.current.config,
      anchor: () => {
        const a = resolveAnchor(latest.current.options.anchor)
        return typeof a === 'function' ? a() : a
      },
      fire,
    })
  }, [name, fire])

  // Bake sprites while the browser is idle so the first click is instant.
  useEffect(() => {
    const run = () => void engine().preload(mergeConfig(config, name ? registry().overrides.get(name) : undefined))
    if ('requestIdleCallback' in window) {
      const id = requestIdleCallback(run, { timeout: 1500 })
      return () => cancelIdleCallback(id)
    }
    const t = setTimeout(run, 200)
    return () => clearTimeout(t)
  }, [config, name])

  return { fire, clear: useCallback(() => engine().clear(), []) }
}
