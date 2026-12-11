// README GIF: renders demo/record.html in headless Chromium with a virtual clock
// (every frame stepped exactly, so the GIF is smooth whatever the machine does).
//   pnpm dev   (in another terminal)
//   pnpm gif   → docs/confetti.gif
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { chromium } from 'playwright-core'

const URL = process.env.URL ?? 'http://localhost:5181/record.html'
const OUT = process.env.OUT ?? 'docs/confetti.gif'
const W = 720
const H = 405
const FPS = 25
const SECONDS = 4.8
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

const cue = (name: string) =>
  page.evaluate((n) => {
    ;(window as unknown as Record<string, () => void>)[n]()
    return new Promise((r) => setTimeout(r, 30)) // let fire()'s awaits settle
  }, name)

const total = Math.round(SECONDS * FPS)
for (let f = 0; f < total; f++) {
  if (f === Math.round(0.12 * FPS)) await cue('__fireBehind')
  if (f === Math.round(1.25 * FPS)) await cue('__fireCorners')
  await page.evaluate((ms) => (window as unknown as { __advance: (ms: number) => void }).__advance(ms), 1000 / FPS)
  await page.screenshot({ path: `${FRAMES}/f${String(f).padStart(4, '0')}.png` })
}
await browser.close()

mkdirSync(OUT.replace(/\/[^/]+$/, ''), { recursive: true })
const raw = `${FRAMES}/raw.gif`
execFileSync('ffmpeg', [
  '-v', 'error', '-y', '-framerate', String(FPS), '-i', `${FRAMES}/f%04d.png`,
  '-vf', `scale=${W}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`,
  '-loop', '0', raw,
])
execFileSync('gifsicle', ['-O3', '--lossy=25', raw, '-o', OUT])
console.log(`${OUT}: ${total} frames, ${(statSync(OUT).size / 1024).toFixed(0)} KB`)
