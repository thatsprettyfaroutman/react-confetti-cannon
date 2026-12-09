import { DEFAULT_COLORS } from '../core/defaults'
import { circle, emoji, path, rect, streamer } from '../core/shapes'
import type { ConfettiConfig, Shape, ShapeOptions } from '../core/types'

const FEATHER_PATHS = [
  // vane
  'M12 1C18.5 6 21 15 19 24c-1.6 7-5 12-6.6 15.5L12 40l-.4-.5C10 36 6.6 31 5 24 3 15 5.5 6 12 1Z',
  // quill
  'M11.4 8h1.2l.5 38h-2.2Z',
]

/** A simple feather (vane + quill layers), feather motion by default. */
export const feather = (opts: ShapeOptions = {}): Shape =>
  path(FEATHER_PATHS, { viewBox: [24, 46], motion: 'feather', ...opts })

const paperShapes = () => [
  rect(),
  rect({ aspect: 1, weight: 0.5 }),
  circle({ weight: 0.4 }),
  streamer({ weight: 0.35, scale: 1.6 }),
]

/**
 * Looks: shapes, colours, size and density. Combine with a physics preset:
 * `{ ...styles.confetti, ...physics.floaty, cannons }`.
 */
export const styles = {
  confetti: {
    shapes: paperShapes(),
    colors: DEFAULT_COLORS,
    size: [8, 16],
    burst: 110,
    stream: 70,
    streamDuration: 1.2,
  },
  pastel: {
    shapes: paperShapes(),
    colors: ['#FFB5C2', '#FFD6A5', '#FDFFB6', '#CAFFBF', '#9BF6FF', '#BDB2FF'],
    size: [8, 16],
    burst: 110,
    stream: 70,
    streamDuration: 1.2,
  },
  metallic: {
    shapes: [rect(), rect({ aspect: 1, weight: 0.4 }), streamer({ weight: 0.4, scale: 1.6 })],
    colors: [
      { gradient: ['#FFF4C2', '#E0B000', '#8C6A10'], angle: 35 },
      { gradient: ['#FFFFFF', '#BCC1CC', '#6B7080'], angle: 35 },
      { gradient: ['#FFE6C7', '#D0823A', '#7A3E12'], angle: 35 },
    ],
    size: [8, 16],
    burst: 100,
    stream: 60,
    streamDuration: 1.2,
  },
  feathers: {
    shapes: [feather()],
    colors: [
      '#F3EADF',
      '#D9C4A8',
      '#A9C6BE',
      '#93AECF',
      '#CBA9C6',
      { gradient: ['#F3EADF', '#B89B78'] },
      { gradient: ['#C9DCEB', '#6F8FB8'] },
    ],
    size: [18, 30],
    burst: 45,
    stream: 40,
    streamDuration: 1.5,
    lifetime: 16,
  },
  emoji: {
    shapes: [emoji('🎉'), emoji('✨', { weight: 0.6 }), emoji('🪶', { weight: 0.5, motion: 'feather' })],
    size: [22, 36],
    burst: 50,
    stream: 0,
  },
} satisfies Record<string, ConfettiConfig>

export type StyleName = keyof typeof styles
