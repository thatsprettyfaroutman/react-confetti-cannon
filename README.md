# 🎉 react-confetti-cannon

**Point. Aim. _Fwoomp._** Confetti cannons for React: fast, zero-dependency, and with an editor for aiming the cannons by hand.

[![npm](https://img.shields.io/npm/v/react-confetti-cannon?color=ff5f8f&label=npm)](https://www.npmjs.com/package/react-confetti-cannon)
![zero dependencies](https://img.shields.io/badge/dependencies-0-7c5cff)

**[▶ Play with the live demo](https://thatsprettyfaroutman.github.io/react-confetti-cannon/)** (press ⌥C for the editor)

![Paper confetti bursting from behind a card and raining down in front of it](https://raw.githubusercontent.com/thatsprettyfaroutman/react-confetti-cannon/master/docs/confetti.gif)

## ✨ What's in the box

- 🎯 **An editor you aim by hand.** Drag the cannons around your actual page, swing their aim, watch the predicted arcs, then copy the config into your code.
- 🪄 **Dev mode on demand.** Add `?confetti` to any URL (or type `confetti.edit()` in the console) and the editor appears. Until then it isn't even downloaded.
- 🎨 **Bring your own confetti.** Any SVG (inline or by URL), images, emoji, multi-colour paths and gradients, with a say in exactly how much of each colour you get.
- 🃏 **Depth.** Pieces can rise from _behind_ a card or modal and rain down in front of it.
- 🪶 **Real feather physics.** Falling-leaf aerodynamics, the kind with a paper behind it.
- 🔊 **Pop!** An optional champagne-cork pop, or any sound of your own (chickens, say).
- 🏎 **Fast and polite.** One shared canvas, a typed-array particle pool and a sprite atlas, so each piece costs one `drawImage`. The animation loop only runs while confetti is in the air.
- 🧩 **Next.js ready.** SSR-safe, `'use client'` built in, works in the App Router.

## 📦 Install

```sh
npm i react-confetti-cannon
```

## 🚀 Fire your first cannon

```tsx
'use client'
import { useConfetti } from 'react-confetti-cannon'

export function CelebrateButton() {
  const { fire } = useConfetti({
    cannons: [
      { x: 0, y: 1, angle: 35, spread: 40, power: 4.4 }, // bottom left, aiming right
      { x: 1, y: 1, angle: -35, spread: 40, power: 4.4 }, // bottom right, aiming left
    ],
  })
  return <button onClick={() => fire()}>Celebrate</button>
}
```

That's it. `fire()` returns a promise that resolves once the last piece has landed. Outside React, `import { fire } from 'react-confetti-cannon'` and call `fire(config)`.

## 🎯 Aim with your mouse

Give a cannon a name, then drop `<ConfettiDevTools />` somewhere global (your root layout is perfect):

```tsx
const { fire } = useConfetti(config, { name: 'signup' })
```

```tsx
import { ConfettiDevTools } from 'react-confetti-cannon'

<ConfettiDevTools />
```

It renders nothing and loads nothing until you ask for it:

- **`?confetti`** in the URL turns dev mode on (it sticks for the tab; `?confetti=off` turns it off)
- or in the browser console: **`confetti.edit()`**, `confetti.off()`, `confetti.list()`, `confetti.fire('signup')`

Then press **⌥C** (or the 🎉 button):

![The editor: dragging a cannon's aim updates the predicted arcs, then it fires](https://raw.githubusercontent.com/thatsprettyfaroutman/react-confetti-cannon/master/docs/editor.gif)


- drag a cannon's body to move it, its white tip for angle and max power, the hollow dot for min power, the yellow knobs for spread (Shift snaps)
- **📍 Attach** the cannons to any element on the page by clicking it
- dotted lines preview where the strongest and weakest pieces will fly
- switch **style** and **sound**, tweak counts, sizes, physics, **colours and how much of each**, then hit **F** to fire
- **Copy config** gives you a ready-to-paste object

Your own looks and sounds can join the Style and Sound menus:

```tsx
<ConfettiDevTools
  styles={{ 'Logo feathers': { shapes: [svg('/feather.svg', { motion: 'feather' })], colors: brandColors } }}
  sounds={{ Cork: { src: '/sfx/cork.mp3' }, Hen: { src: ['/sfx/bawk-1.mp3', '/sfx/bawk-2.mp3'] } }}
/>
```

Edits live in your browser only (localStorage), so dev mode is harmless to leave in production; your visitors never see your experiments. Want it locked anyway? `<ConfettiDevTools param={false} global={false} />`, or mount the editor yourself with `import { ConfettiEditor } from 'react-confetti-cannon/editor'`.

The editor also works on top of open modals (Radix Dialog and friends), so you can aim cannons at a modal while it's open.

## 🎨 Presets

Looks and physics are separate presets, so you can mix and match:

```tsx
import { styles, physics, useConfetti } from 'react-confetti-cannon'

const { fire } = useConfetti({ ...styles.pastel, ...physics.floaty, cannons })
```

- **`styles`**: `confetti`, `pastel`, `metallic`, `feathers`, `emoji` (shapes, colours, size, how many)
- **`physics`**: `paper`, `floaty`, `snappy`, `feather`, `featherGentle`, `featherWild` (how they move, including `motion`, which overrides each shape's own)

## 🧭 Cannons

| field    | meaning                                                                   |
| -------- | ------------------------------------------------------------------------- |
| `x`, `y` | 0–1 across the anchor box (the viewport, unless you anchor to an element) |
| `angle`  | degrees, 0 = straight up, positive = clockwise                            |
| `spread` | width of the firing cone, in degrees                                      |
| `power`  | launch speed of the fastest pieces, in viewport-heights per second (scales with the screen) |
| `minPower` | launch speed of the slowest pieces; each piece gets a random speed in between (default `power × (1 − powerVariance)`) |
| `clip`   | a shape on the anchor that hides this cannon's pieces while they're inside it (see [Party poppers](#-party-poppers)) |

### Attach cannons to an element

Pass an `anchor` and the cannons' `x`/`y` become relative to that element. It's measured at the moment you fire (and every frame while a stream runs), so it follows layout, scrolling, transforms and portals:

```tsx
const ref = useRef<HTMLButtonElement>(null)
const { fire } = useConfetti(
  { cannons: [{ x: 0.5, y: 0.5, angle: 0, spread: 360, power: 1.1 }] }, // a little pop in every direction
  { anchor: ref },
)
```

`anchor` takes a ref, an element, a CSS selector, or a function returning an element or a `DOMRect`.

Because a stream re-aims every frame, its cannons ride along with a moving element. Drive-by confetti:

![A card sways left and right while confetti streams out from behind it](https://raw.githubusercontent.com/thatsprettyfaroutman/react-confetti-cannon/master/docs/driveby.gif)

When the anchor goes away (the element unmounts or turns `display: none`, the selector stops matching), the stream ends there and the pieces already in the air finish their fall. Confetti never jumps to the whole screen instead. A fire whose anchor is missing from the start does nothing and warns in the console.

To end a stream yourself, call `stop()`. It only stops that hook's streams; everything in flight keeps falling:

```tsx
const { fire, stop } = useConfetti({ stream: 160, streamDuration: 10, cannons }, { anchor: ref })
useEffect(() => {
  if (!driving) return
  fire()
  return stop
}, [driving, fire, stop])
```

No ref handy? Put the selector in the config instead, where it also wins over the hook's `anchor`:

```tsx
useConfetti({ anchor: '#signup-modal', cannons }) // or '[data-confetti="hero"]', or 'viewport'
```

Or skip the typing: in the editor, hit **📍 Attach**, hover the page (↑/↓ walks to the parent/child), and click. The cannons stay where they are on screen, now attached to that element, and **Copy config** includes the `anchor` selector. It prefers an `id` or a `data-confetti` attribute, so giving your element one makes the selector sturdy.

### 🪟 Modals

A modal is just another anchor. Fire once it has finished animating in, so the box you aim at is the final one:

```tsx
const contentRef = useRef<HTMLDivElement>(null)
const { fire } = useConfetti(
  {
    cannons: [
      { x: 0.12, y: 0.35, angle: -24, spread: 60, power: 3.2 },
      { x: 0.88, y: 0.35, angle: 24, spread: 60, power: 3.2 },
    ],
    layer: { rise: 'behind-modal', fall: 'front' }, // optional: rise behind the modal, fall in front
  },
  { name: 'welcome', anchor: contentRef },
)

useEffect(() => {
  if (!open) return
  const t = setTimeout(() => fire(), 220)
  return () => clearTimeout(t)
}, [open, fire])

<Dialog.Portal>
  <Dialog.Overlay />
  <ConfettiLayer name="behind-modal" /> {/* between the overlay and the modal */}
  <Dialog.Content ref={contentRef}>…</Dialog.Content>
</Dialog.Portal>
```

Native `<dialog>` modals live in the browser's top layer, above every z-index. While one is open, the confetti canvas quietly joins the top layer too, so it still flies over your modal.

### 🎉 Party poppers

Got a picture of a party popper? Put the cannon deep inside it and give it a `clip`: the popper's outline, as SVG path data. The cannon's pieces stay hidden while they're inside the shape, cut cleanly along its edge, so they burst out of the popper's mouth:

```tsx
const POPPER = {
  path: 'M167 306 L215 388 … Z M152 325 A70 29 -38.5 1 0 43 413 A70 29 -38.5 1 0 152 325 Z', // body, then the mouth as a hole
  viewBox: [864, 1152], // the image's own pixel size
  fillRule: 'evenodd', // so the mouth subpath is a hole
} as const

const imgRef = useRef<HTMLImageElement>(null)
const { fire } = useConfetti(
  { cannons: [{ x: 0.227, y: 0.423, angle: -40.5, spread: 30, power: 2.4, clip: POPPER }] },
  { anchor: imgRef },
)
```

The path is stretched onto the anchor's box every frame (like `preserveAspectRatio="none"`), so it follows the image through layout, scrolling, transforms and animations. Trace it in the image's own pixels and set `viewBox` to the image's size; an SVG-style `[minX, minY, width, height]` works too. `fillRule` is `'nonzero'` by default, as in SVG. The clip works on any canvas, the top one or a `<ConfettiLayer>`, and it's skipped when the anchor is the viewport or gone. The editor outlines the shape on the selected cannon, so you can line the cannon up inside it.

## 🃏 Behind the card, then in front

Put a `<ConfettiLayer>` right before an element, give that element `position: relative` (so it paints over the layer), and send pieces to the layer while they rise:

```tsx
<ConfettiLayer name="behind" />
<section ref={cardRef} style={{ position: 'relative' }}>…</section>

useConfetti(
  { cannons: [{ x: 0.5, y: 0.7, angle: 0, spread: 100, power: 3.8 }], layer: { rise: 'behind', fall: 'front' } },
  { anchor: cardRef },
)
```

Pieces start on `behind`, hidden by the card, and hop to the top canvas (`'front'`) once they peak and start falling. That's the GIF up top. `layer: 'behind'` keeps everything behind.

## 🌈 Colours, and how much of each

```ts
useConfetti({
  colors: ['#ff5f8f', '#ffd43b', '#2ec5ff', { gradient: ['#7c5cff', '#ff9f43'], angle: 45 }],
  colorWeights: [4, 3, 2, 1], // relative: 40%, 30%, 20%, 10%
})
```

Weights are relative: `[6, 3, 1]` means 60%, 30% and 10%. Without `colorWeights` every colour gets an even share. Gradients work anywhere a colour does. In the editor, each colour gets a swatch and a weight, with its percentage worked out for you.

## 🖼 Bring your own confetti

```ts
import { svg, path, image, emoji, rect, circle, streamer } from 'react-confetti-cannon'

svg('/logo.svg') // any SVG by URL, in its own colours
svg('/logo.svg', { recolor: true }) // ...or as a silhouette painted with your palette
svg('<svg viewBox="0 0 24 24">…</svg>') // inline markup works too (currentColor = palette)
svg('/feather.svg', { motion: 'feather' }) // drifts down like a feather

path([vaneD, quillD], { viewBox: [24, 46], colors: [['#8383D2', '#3A3AA1']] }) // multi-colour: one paint per layer
rect({ colors: [{ gradient: ['#ffd43b', '#ff6b6b'], angle: 90 }] })
image('/sticker.png') // pass { tint: true } for a palette silhouette
emoji('🦄')
```

Every shape takes `weight` (how often it appears), `scale`, its own `colors`, `motion: 'tumble' | 'feather'`, and for feathers `base: [x, y]` (where the quill is; found automatically otherwise).

```ts
useConfetti({ shapes: [svg('/star.svg', { recolor: true, weight: 2 }), circle(), streamer({ weight: 0.5 })] })
```

## 🪶 Feathers

`motion: 'feather'` runs the falling-leaf model of Andersen, Pesavento & Wang (JFM 2005), using the shaft as the plate:

- drag is much stronger through the feather than along it, so a tilted feather glides
- added mass, the Munk moment, and translational plus rotational lift together make the swing
- a righting moment from the vane's curve (feathers are slightly bowl-shaped) turns chaotic tumbling into gentle rocking
- the cannon's air blast carries them for a moment, then slow air currents take over

Motion and rotation share the screen plane, so a feather always banks into its swing. A little roll around the shaft plus pre-baked shading fake the third dimension, and each piece still costs one `drawImage`.

| `feather.*` | default |                                                    |
| ----------- | ------- | -------------------------------------------------- |
| `fall`      | `0.15`  | fall speed lying flat, viewport-heights/s          |
| `swing`     | `3.5`   | swing size: wider and slower                       |
| `glide`     | `3`     | drag through ÷ along the feather: longer glides    |
| `lift`      | `1`     | how much each swing swoops up at its end           |
| `soften`    | `1`     | rotational damping: rounder, calmer rocking        |
| `curl`      | `0.2`   | vane curvature: keeps it rocking instead of diving |
| `weight`    | `1`     | more momentum, swoops further, can tumble          |
| `roll`      | `0.5`   | visual turn around the shaft                       |
| `air`       | `0.04`  | random air currents, viewport-heights/s            |
| `jet`       | `0.2`   | seconds the cannon blast carries feathers          |

Not feeling the physics? `{ ...physics.paper }` makes feathers flutter like paper confetti instead.

## 🔊 Pop!

Sound is off by default. `sound: true` pops a champagne cork, once per fire, panned to where your cannons are. Bring your own sounds whenever you like:

```ts
useConfetti({ sound: true }) // the built-in cork
useConfetti({ sound: '/sfx/bawk.mp3' }) // your own sample
useConfetti({ sound: ['/sfx/bawk-1.mp3', '/sfx/bawk-2.mp3'] }) // one picked at random per fire
useConfetti({ sound: { src: '/sfx/bawk.mp3', volume: 0.3 } }) // volume 0–1, default 0.5

fire({ sound: '/sfx/rooster.mp3' }) // or just for this one fire
configure({ volume: 0 }) // global mute, e.g. for a site-wide sound toggle
```

Browsers only allow sound after someone has interacted with the page, so a fire from a click goes _pop_ and an auto-fire on page load stays quiet. Sounds are fetched and decoded ahead of time, and the cork only downloads if you use it.

(We tried chickens. Highly recommended. 🐔)

The cork is "Champagne Cork" by [KenRT](https://freesound.org/people/KenRT/sounds/392624/), CC0.

## ⚙️ All the knobs

| option                     | default            |                                                      |
| -------------------------- | ------------------ | ---------------------------------------------------- |
| `cannons`                  | one, bottom centre | see [Cannons](#-cannons)                             |
| `burst`                    | `90`               | pieces per cannon, all at once                       |
| `stream`, `streamDuration` | `0`, `1`           | extra pieces per cannon, spread over N seconds       |
| `shapes`                   | rects + circles    |                                                      |
| `colors`                   | 6 cheerful colours | the palette (shapes can bring their own)             |
| `colorWeights`             | even               | how much of each colour                              |
| `size`                     | `[8, 16]`          | CSS px, longest side                                 |
| `gravity`                  | `1`                | viewport-heights / s²                                |
| `drag`                     | `4`                | higher = pops, then floats                           |
| `flutter`                  | `1`                | side-to-side sway                                    |
| `spin`                     | `1`                | spin / flip speed                                    |
| `powerVariance`            | `0.5`              | for cannons without `minPower`: 0 = all at full power |
| `anchor`                   | hook's `anchor`    | CSS selector of the element to attach to, or `'viewport'` |
| `lifetime`                 | `10`               | seconds before a piece fades out                     |
| `delay`                    | `0`                | seconds                                              |
| `motion`                   | per shape          | force `'tumble'` or `'feather'` for every shape      |
| `feather`                  | see above          | physics for `motion: 'feather'`                      |
| `layer`                    | top canvas         | a `<ConfettiLayer>` name, or `{ rise, fall }`        |
| `sound`                    | `false`            | `true` (cork), a URL, URLs, or `{ src, volume }`     |
| `reducedMotion`            | `'reduce'`         | `'reduce'` (¼ of the pieces), `'skip'` or `'ignore'` |

`drag`, `flutter` and `spin` only affect paper (`tumble`) pieces.

## 🧰 Odds and ends

- `preload(config)` bakes sprites and loads images and sounds ahead of time (the hook does this when the browser is idle)
- `stop()` ends every running stream but lets the pieces in flight land; outside React, tag fires with `fire(config, { key: 'party' })` and end just those with `stop('party')`
- `clear()` sweeps everything away instantly
- `stats()` gives live piece count, fps and frame time, handy for a perf HUD
- `configure({ zIndex, maxParticles, maxDpr, volume })` sets global options
- `mergeConfig(...configs)` and `defineConfetti(config)` help build configs outside components
- accessibility: the canvas is `aria-hidden` and ignores the pointer, and `prefers-reduced-motion` is respected (see `reducedMotion`)

## ⬆️ Upgrading from 0.x

v1 is a complete rewrite. The `<Confetti launchPoints … />` component is gone; use the `useConfetti` hook instead:

| 0.x                   | v1                                        |
| --------------------- | ----------------------------------------- |
| `launchPoints`        | `cannons` (relative 0–1 positions)        |
| `burstAmount`         | `burst`                                   |
| `afterBurstAmount`    | `stream`                                  |
| `onEnd`               | `await fire()`                            |
| `gravity` (`Vector2`) | `gravity` (a number, viewport-heights/s²) |

## 🛠 Develop

```sh
pnpm dev      # demo + editor at http://localhost:5181
pnpm build
pnpm gif      # re-record docs/confetti.gif (needs pnpm dev running); SCENE=driveby|editor pnpm gif for the others
pnpm sim      # headless feather flight metrics
pnpm strobe   # stroboscopic PNG of simulated feathers, e.g. pnpm strobe 'panels=swing=2;swing=5'
```

## License

MIT. Go make someone's day. 🎊
