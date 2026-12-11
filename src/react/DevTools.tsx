import { useEffect, useState, useSyncExternalStore, type ComponentType } from 'react'
import { registry } from '../core/registry'
import type { ConfettiEditorProps } from '../editor/Editor'

export interface ConfettiDevToolsProps extends ConfettiEditorProps {
  /**
   * URL parameter that turns dev mode on: `?confetti`. `?confetti=off` turns it
   * off again. It sticks for the browser tab, so navigating keeps it on.
   * Default `'confetti'`; `false` disables the URL switch.
   */
  param?: string | false
  /**
   * Console helper: `confetti.edit()`, `confetti.off()`, `confetti.fire(name?)`,
   * `confetti.list()`. Default `'confetti'`; `false` = none. Never overwrites an
   * existing global of the same name (e.g. canvas-confetti's).
   */
  global?: string | false
}

const KEY = 'react-confetti-cannon:dev'
const OPEN_KEY = 'react-confetti-cannon:open'
const OFF = new Set(['off', '0', 'false', 'no'])

const session = () => {
  try {
    return window.sessionStorage
  } catch {
    return undefined
  }
}

// Tiny store so the console helper and the component agree.
const dev = {
  on: false,
  listeners: new Set<() => void>(),
  set(on: boolean, open = false) {
    const s = session()
    if (on) {
      s?.setItem(KEY, '1')
      if (open) s?.setItem(OPEN_KEY, 'true')
    } else s?.removeItem(KEY)
    if (dev.on === on) return
    dev.on = on
    dev.listeners.forEach((l) => l())
  },
  subscribe: (fn: () => void) => (dev.listeners.add(fn), () => void dev.listeners.delete(fn)),
  get: () => dev.on,
}

/**
 * Dev mode on demand: renders nothing (and loads nothing) until switched on
 * with `?confetti` in the URL or `confetti.edit()` in the console. Then it
 * lazy-loads the editor, so production bundles only carry this tiny switch.
 *
 * ```tsx
 * <ConfettiDevTools />                 // e.g. in your root layout
 * ```
 *
 * Edits only ever live in the browser that made them, so it's safe to leave
 * in production; pass `param={false} global={false}` to lock it down anyway.
 */
export function ConfettiDevTools({ param = 'confetti', global = 'confetti', ...editorProps }: ConfettiDevToolsProps) {
  const on = useSyncExternalStore(dev.subscribe, dev.get, () => false)
  const [Editor, setEditor] = useState<ComponentType<ConfettiEditorProps>>()

  // URL switch + sticky tab state.
  useEffect(() => {
    const value = param ? new URLSearchParams(window.location.search).get(param) : null
    if (value != null) dev.set(!OFF.has(value.toLowerCase()), true)
    else if (session()?.getItem(KEY)) dev.set(true)
  }, [param])

  // Console helper.
  useEffect(() => {
    if (!global) return
    const w = window as unknown as Record<string, unknown>
    if (w[global] !== undefined) return
    const api = {
      /** Turn dev mode on and open the editor. */
      edit: () => (dev.set(true, true), '🎉 confetti dev mode on · ⌥C toggles the editor · confetti.off() to leave'),
      /** Leave dev mode (edits stay saved in this browser). */
      off: () => (dev.set(false), 'confetti dev mode off'),
      /** Fire a named cannon, or every named cannon. */
      fire: (name?: string) => {
        const entries = [...registry().entries.values()].filter((e) => !name || e.name === name)
        entries.forEach((e) => void e.fire())
        return entries.map((e) => e.name)
      },
      /** Names of the cannons on this page. */
      list: () => [...registry().entries.keys()],
    }
    w[global] = api
    return () => {
      if (w[global] === api) delete w[global]
    }
  }, [global])

  // Load the editor only once dev mode is on.
  useEffect(() => {
    if (!on || Editor) return
    let alive = true
    import('../editor/Editor').then((m) => alive && setEditor(() => m.ConfettiEditor))
    return () => {
      alive = false
    }
  }, [on, Editor])

  return on && Editor ? <Editor {...editorProps} /> : null
}
