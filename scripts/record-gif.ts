// README GIF: renders demo/record.html in headless Chromium with a virtual clock
// (every frame stepped exactly, so the GIF is smooth whatever the machine does).
//   pnpm dev   (in another terminal)
//   pnpm gif                  → docs/confetti.gif  (scene: burst)
//   SCENE=driveby pnpm gif    → docs/driveby.gif
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { chromium } from 'playwright-core'

const SCENE = process.env.SCENE ?? 'burst'
const URL = process.env.URL ?? `http://localhost:5181/record.html?scene=${SCENE}`
const OUT = process.env.OUT ?? (SCENE === 'burst' ? 'docs/confetti.gif' : `docs/${SCENE}.gif`)
const W = 720
const H = 405
const FPS = 25
// Output size: the moving card changes more pixels per frame, so drive-by is a bit smaller.
const GIF_WIDTH = Number(process.env.GIF_WIDTH ?? (SCENE === 'driveby' ? 640 : W))
const GIF_FPS = Number(process.env.GIF_FPS ?? (SCENE === 'driveby' ? 20 : FPS))
const FRAMES = '/tmp/rcc-gif'

/** Any cached Playwright headless shell (newest first), unless CHROME is set. */
function chrome() {
  if (process.env.CHROME) return process.env.CHROME
  const base = `${homedir()}/Library/Caches/ms-playwright`
  if (!existsSync(base)) return undefined
  for (const d of readdirSync(base).filter((n) => n.startsWith('chromium_headless_shell-')).sort().reverse()) {
    for (const sub of ['chrome-headless-shell-mac-arm64', 'chrome-headless-shell-mac-x64', 'chrome-headless-shell-linux64']) {
      const p = `${base}/${d}/${sub}/chrome-headless-shell`
      if (existsSync(p)) return p
    }
  }
  return undefined
}

rmSync(FRAMES, { recursive: true, force: true })
mkdirSync(FRAMES, { recursive: true })

const browser = await chromium.launch({ executablePath: chrome() })
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 })
await page.addInitScript(() => {
  let now = 0
  let id = 0
  const queue = new Map<number, FrameRequestCallback>()
  performance.now = () => now
  window.requestAnimationFrame = (cb) => (queue.set(++id, cb), id)
  window.cancelAnimationFrame = (i) => void queue.delete(i)
  ;(window as unknown as { __advance: (ms: number) => void }).__advance = (ms) => {
    now += ms
    const cbs = [...queue.values()]
    queue.clear()
    for (const cb of cbs) cb(now)
  }
})
await page.goto(URL)
await page.evaluate(() => (window as unknown as { __ready: Promise<unknown> }).__ready)
await page.waitForTimeout(300)

// The scene says how long it is and when to fire.
const { seconds, cues } = await page.evaluate(() => {
  const w = window as unknown as { __seconds: number; __cues: { at: number; run: string }[] }
  return { seconds: w.__seconds, cues: w.__cues }
})
const cue = (name: string) =>
  page.evaluate((n) => {
    ;(window as unknown as Record<string, () => void>)[n]()
    return new Promise((r) => setTimeout(r, 30)) // let fire()'s awaits settle
  }, name)

const total = Math.round(seconds * FPS)
for (let f = 0; f < total; f++) {
  for (const c of cues) if (f === Math.round(c.at * FPS)) await cue(c.run)
  await page.evaluate((ms) => (window as unknown as { __advance: (ms: number) => void }).__advance(ms), 1000 / FPS)
  await page.screenshot({ path: `${FRAMES}/f${String(f).padStart(4, '0')}.png` })
}
await browser.close()

mkdirSync(OUT.replace(/\/[^/]+$/, ''), { recursive: true })
const raw = `${FRAMES}/raw.gif`
execFileSync('ffmpeg', [
  '-v', 'error', '-y', '-framerate', String(FPS), '-i', `${FRAMES}/f%04d.png`,
  '-vf', `fps=${GIF_FPS},scale=${GIF_WIDTH}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=${SCENE === 'driveby' ? 128 : 160}:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`,
  '-loop', '0', raw,
])
execFileSync('gifsicle', ['-O3', `--lossy=${SCENE === 'driveby' ? 45 : 25}`, raw, '-o', OUT])
console.log(`${OUT}: ${total} frames, ${(statSync(OUT).size / 1024).toFixed(0)} KB`)
