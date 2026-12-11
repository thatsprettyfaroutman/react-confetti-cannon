# 🎉 react-confetti-cannon

Fast, zero-dependency confetti for React, with a visual editor for aiming the cannons and support for your own shapes (SVGs, images, emoji, multi-colour paths).

- **One shared canvas.** The animation loop runs only while pieces are flying and stops when the last one is gone. The canvas releases its memory while idle.
- **Fast.** Pieces live in preallocated typed arrays (nothing allocated per frame). Every shape × colour is pre-rendered into a sprite atlas, so each piece costs one `drawImage`. Sizing follows devicePixelRatio, and physics is driven by frame time, so it looks the same at 60 and 120 Hz.
- **Edit mode.** Drag cannons around the page, aim them, see the predicted arcs, tune physics, then copy the config into your code.
- **Custom confetti.** `rect`, `circle`, `streamer`, `path` (multi-layer), `svg`, `image`, `emoji`, each with its own colours, weights and motion: `tumble` (paper) or `feather` (falling-leaf aerodynamics).
- **SSR-safe.** Works in the Next.js App Router (`'use client'` is built in).

## Install

```sh
pnpm add react-confetti-cannon
```

## Use

```tsx
'use client'
import { useConfetti, rect, circle } from 'react-confetti-cannon'

export function CelebrateButton() {
  const { fire } = useConfetti({
    cannons: [
      { x: 0, y: 1, angle: 35, spread: 40, power: 4.4 },
      { x: 1, y: 1, angle: -35, spread: 40, power: 4.4 },
    ],
    burst: 100,
    shapes: [rect(), circle({ weight: 0.5 })],
  })
  return <button onClick={() => fire()}>Celebrate</button>
}
```

`fire()` returns a promise that resolves when the last piece of that shot is gone. Outside React, use `fire(config)` from the package directly.

### Presets

Styles (look) and physics (motion) are separate, so mix and match:

```tsx
import { styles, physics, useConfetti } from 'react-confetti-cannon'

const { fire } = useConfetti({ ...styles.feathers, ...physics.paper, cannons })
```

- `styles`: `confetti`, `pastel`, `metallic`, `feathers`, `emoji` (shapes, colours, size, density)
- `physics`: `paper`, `floaty`, `snappy`, `feather`, `featherGentle`, `featherWild` (complete physics, including `motion`, which overrides the shapes' own)

### Cannons

| field    | meaning                                                                          |
| -------- | -------------------------------------------------------------------------------- |
| `x`, `y` | 0–1 across the anchor box (the viewport by default)                              |
| `angle`  | degrees, 0 = straight up, positive = clockwise                                   |
| `spread` | width of the firing cone in degrees                                              |
| `power`  | launch speed in viewport-heights per second, so the look scales with the screen |

Anchor the cannons to an element so they follow layout and scrolling:

```tsx
const ref = useRef<HTMLButtonElement>(null)
const { fire } = useConfetti(
  { cannons: [{ x: 0.5, y: 0.5, angle: 0, spread: 360, power: 1.1 }] },
  { anchor: ref },
)
```

### Config

| option                     | default          |                                                      |
| -------------------------- | ---------------- | ---------------------------------------------------- |
| `burst`                    | `90`             | pieces per cannon at once                            |
| `stream`, `streamDuration` | `0`, `1`         | extra pieces per cannon, spread over N seconds       |
| `shapes`                   | rects + circles  |                                                      |
| `colors`                   | 6-colour palette | global palette (shapes can override)                 |
| `size`                     | `[8, 16]`        | CSS px, longest side                                 |
| `gravity`                  | `1`              | viewport-heights / s²                                |
| `drag`                     | `4`              | higher = pops then floats                            |
| `flutter`                  | `1`              | side-to-side sway                                    |
| `spin`                     | `1`              | spin / flip speed                                    |
| `powerVariance`            | `0.5`            | 0 = every piece at full power                        |
| `lifetime`                 | `10`             | seconds before a piece fades out                     |
| `delay`                    | `0`              | seconds                                              |
| `reducedMotion`            | `'reduce'`       | `'reduce'` (¼ of the pieces), `'skip'` or `'ignore'` |
| `feather`                  | see below        | physics for `motion: 'feather'` shapes               |

`drag`, `flutter` and `spin` only affect paper (`tumble`) pieces.

### Feathers

`motion: 'feather'` uses the falling-leaf model of Andersen, Pesavento & Wang (JFM 2005) in the screen plane, with the shaft as the plate:
- drag much stronger through the feather than along it, so a tilted feather glides
- added mass, the Munk moment, and translational + rotational lift, which together make the swing
- a righting moment from the vane's curvature (feathers are slightly bowl-shaped), which turns the chaotic plate into gentle pendulum-like rocking
- the cannon's air blast carrying them before it fades, plus slow air currents

Motion and rotation share the screen plane, so a feather always banks into its swing. A small visual roll around the shaft plus pre-baked shading add depth (still one `drawImage` per piece).

| `feather.*` | default | |
| ----------- | ------- | ------------------------------------------------------------- |
| `fall`      | `0.15`  | fall speed lying flat, viewport-heights/s                     |
| `swing`     | `3.5`   | swing size (aerodynamic length × drawn size): wider, slower   |
| `glide`     | `3`     | drag through ÷ along the feather: longer glides               |
| `lift`      | `1`     | how much each swing swoops up at its end                      |
| `soften`    | `1`     | rotational damping: rounder, calmer rocking                   |
| `curl`      | `0.2`   | vane curvature: keeps it rocking level instead of diving      |
| `weight`    | `1`     | more momentum, swoops further, can tumble                     |
| `roll`      | `0.5`   | visual turn around the shaft                                  |
| `air`       | `0.04`  | random air currents, viewport-heights/s                       |
| `jet`       | `0.2`   | seconds the cannon blast carries feathers                     |

The shaft runs from the tip to the quill end, which is found as the lowest point of the drawn shape; override with `base: [x, y]` (0–1 of the shape box).

### Depth: behind a card, then in front

Add a `<ConfettiLayer>` right before the element, give that element `position: relative` (so it paints over the layer), and send pieces to the layer while they rise:

```tsx
<ConfettiLayer name="behind" />
<section ref={cardRef} style={{ position: 'relative' }}>…</section>

useConfetti(
  { cannons: [{ x: 0.5, y: 0.3, angle: 0, spread: 36, power: 3.8 }], layer: { rise: 'behind', fall: 'front' } },
  { anchor: cardRef },
)
```

Pieces start on `behind`, hidden by the card, and move to the top canvas (`'front'`) once they top out and start falling. The switch is one-way. `layer: 'behind'` keeps everything behind.

## Edit mode

Give a cannon a name and mount the editor (development only):

```tsx
const { fire } = useConfetti(config, { name: 'signup' })
```

```tsx
// e.g. in your root layout (a client component)
import { ConfettiEditor } from 'react-confetti-cannon/editor'

{process.env.NODE_ENV === 'development' && <ConfettiEditor />}
```

Press **⌥C** (or the 🎉 button):

- drag a cannon's body to move it, its white tip for angle and power, and the yellow knobs for spread (Shift snaps)
- dotted lines show where full-power and minimum-power pieces fly
- sliders cover counts, size and physics; **F** fires
- **Copy config** puts a ready-to-paste object on the clipboard

Edits are saved in localStorage and applied only while the editor is mounted, so production is never affected.

## Custom shapes

```ts
import { path, svg, image, emoji, rect } from 'react-confetti-cannon'

// SVG markup. If it uses currentColor it is painted with the palette.
const feather = svg(featherSvgString, { motion: 'feather' })

// Multi-colour: one path per layer, one paint per layer
const twoTone = path([vaneD, quillD], {
  viewBox: [24, 46],
  colors: [
    ['#8383D2', '#3A3AA1'],
    ['#40B84C', '#137547'],
  ],
})

// Gradients work wherever a colour does
rect({ colors: [{ gradient: ['#ffd43b', '#ff6b6b'], angle: 90 }] })

image('/logo.png') // keeps its own colours (pass { tint: true } to use as a silhouette)
emoji('🎉')
```

Shape options: `weight` (spawn probability), `scale`, `colors`, `motion: 'tumble' | 'feather'`, `base` (feathers).

### Sound

Off by default. `sound: true` plays a synthesised party popper (crack, thump, air, paper crackle; no audio files), once per fire, panned to where the cannons sit on screen, with a paper hiss while a `stream` sprays. Every shot is a little different.

```ts
useConfetti({ sound: true })
useConfetti({ sound: { volume: 0.3 } })
useConfetti({ sound: { src: ['/sfx/pop-1.mp3', '/sfx/pop-2.mp3'] } }) // your own samples, one picked at random per fire
configure({ volume: 0 }) // global mute (e.g. a site-wide sound toggle)
```

Browsers only allow audio after the user has interacted with the page, so a fire from a click plays sound and an auto-fire on page load stays silent. Custom samples are fetched and decoded on `preload` (the hook does that on idle).

## Other exports

`preload(config)` bakes sprites ahead of time (the hook does this automatically when the browser is idle). `clear()` removes everything. `stats()` returns live piece count, fps and frame time. `configure({ zIndex, maxParticles, maxDpr, volume })` sets global options.

## Develop

```sh
pnpm dev      # demo + editor at http://localhost:5181
pnpm build
pnpm sim      # headless feather flight metrics (node)
pnpm strobe   # stroboscopic PNG of simulated feathers, e.g. pnpm strobe 'panels=swing=2;swing=5'
pnpm sound    # render the synthesised sounds to /tmp/rcc-sound/*.wav + spectrogram.png
```
