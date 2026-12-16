import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { anchorTarget } from '../core/engine'
import { engine, mergeConfig, registry, withCodeClips } from '../core/registry'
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
 * const { fire, stop } = useConfetti({ cannons: [...], shapes: [rect(), circle()] })
 * <button onClick={() => fire()}>Celebrate</button>
 * ```
 * The config can be an inline object. The returned object (and `fire`, `stop`,
 * `clear`) is stable, so it's safe in effect dependencies.
 */
export function useConfetti(config?: ConfettiConfig, options: UseConfettiOptions = {}) {
  const latest = useRef({ config, options })
  useIsoLayoutEffect(() => {
    latest.current = { config, options }
  })
  // Identifies this hook's fires for stop().
  const [key] = useState(() => ({}))

  // The anchor as it is right now (a ref's element can change or unmount).
  const anchorNow = useCallback(() => anchorTarget(resolveAnchor(latest.current.options.anchor)), [])

  const fire = useCallback((override?: ConfettiConfig) => {
    const { config, options } = latest.current
    const edited = options.name ? withCodeClips(registry().overrides.get(options.name), config) : undefined
    const a = options.anchor
    // Live, so a stream stops once its element is gone instead of carrying on from a stale box.
    const anchor = a == null || a === 'viewport' ? a : anchorNow
    return engine().fire(mergeConfig(config, edited, override), { anchor, key })
  }, [anchorNow, key])

  const { name } = options
  useEffect(() => {
    if (!name) return
    return registry().register({ name, config: () => latest.current.config, anchor: anchorNow, fire })
  }, [name, fire, anchorNow])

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

  /** Stop this hook's streams (and its fires still waiting on `delay`). Pieces in flight keep falling. */
  const stop = useCallback(() => engine().stop(key), [key])
  /** Remove all confetti on the page immediately (every hook's, not just this one's). */
  const clear = useCallback(() => engine().clear(), [])
  return useMemo(() => ({ fire, stop, clear }), [fire, stop, clear])
}
