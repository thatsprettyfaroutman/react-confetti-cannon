import { useEffect, useRef, type CSSProperties } from 'react'
import { engine } from '../core/registry'

export interface ConfettiLayerProps {
  /** Referenced from configs as `layer: 'name'` or `layer: { rise: 'name', fall: 'front' }`. */
  name: string
  className?: string
  style?: CSSProperties
}

/**
 * An extra full-viewport canvas at this point in your markup, for depth.
 * Put it right before a card (and give the card `position: relative`) and
 * pieces on this layer fly behind the card:
 *
 * ```tsx
 * <ConfettiLayer name="behind" />
 * <Card style={{ position: 'relative' }}>…</Card>
 * ```
 */
export function ConfettiLayer({ name, className, style }: ConfettiLayerProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => engine().registerLayer(name, ref.current!), [name])
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      data-confetti-layer={name}
      className={className}
      style={{ position: 'fixed', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', ...style }}
    />
  )
}
