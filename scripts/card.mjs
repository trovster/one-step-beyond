// Makes the social card from the running game: npm run card. See docs/artwork.md.
// It starts its own dev server, and needs Playwright's headless Chromium, or Chrome (or set CHROME_BIN).
import { execFile, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { createServer } from 'vite'

const ROOT = resolve(import.meta.dirname, '..'), OUT = resolve(process.argv[2] ?? join(ROOT, 'public/assets/img/og-image.jpg'))
const cache = join(homedir(), 'Library/Caches/ms-playwright')
const BIN = [process.env.CHROME_BIN, ...(existsSync(cache) ? readdirSync(cache).filter(d => d.startsWith('chromium_headless_shell-')).sort().reverse().map(d => join(cache, d, 'chrome-headless-shell-mac-arm64/chrome-headless-shell')) : []), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => p && existsSync(p))
if (!BIN) throw new Error('No Chrome found: set CHROME_BIN')

/** Runs in the page: Rainbow, half way over a stair of the turret, with the logo beside it. Time only passes here, so it comes out the same every time. */
const pose = () => {
  const { game } = window
  if (!game) return setTimeout(pose, 50)
  game.renderer.setAnimationLoop(null)
  document.querySelectorAll('#app > :not(#stairs):not(#splash), #stairs > :not(canvas)').forEach(e => { e.style.display = 'none' })
  const splash = document.getElementById('splash'), logo = splash.querySelector('img')
  splash.style.cssText = 'opacity:1;visibility:visible;transition:none;background:linear-gradient(90deg, rgb(43 26 99 / 0.85), rgb(43 26 99 / 0.5) 36%, transparent 60%)'
  logo.style.cssText = 'left:300px;top:315px;width:470px'
  game.free = () => ({ x: 265, y: 45 })
  game.ratio = 2; game.resize(); game.settle(); game.walk.push(1, 0.5)
  for (let i = 0; i < 60 * 3.88; i++) game.tick(1 / 60)
  game.near = 0.8; game.tick(0)
  game.tick = () => {}
}
const server = await createServer({
  root: ROOT, logLevel: 'error', server: { host: '127.0.0.1', port: 5390, hmr: false, watch: null },
  plugins: [{ name: 'card', transformIndexHtml: () => [{ tag: 'script', injectTo: 'body', children: `Math.random = () => 0 // A full moon.\nconst pose = ${pose}\npose()` }] }],
})
const work = mkdtempSync(join(tmpdir(), 'card-')), png = join(work, 'card.png')
try {
  await server.listen()
  await promisify(execFile)(BIN, ['--headless', `--user-data-dir=${join(work, 'chrome')}`, '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--window-size=1200,630', '--timeout=6000', `--screenshot=${png}`, `${server.resolvedUrls.local[0]}?stairs=turret&spring=rainbow&at=18`], { timeout: 40_000 })
  mkdirSync(dirname(OUT), { recursive: true })
  execFileSync('python3', ['-c', 'import sys; from PIL import Image; Image.open(sys.argv[1]).convert("RGB").save(sys.argv[2], quality=88, optimize=True, progressive=True)', png, OUT])
  console.log(`${OUT}  ${Math.round(statSync(OUT).size / 1024)} KB`)
} finally {
  await server.close()
  rmSync(work, { recursive: true, force: true, maxRetries: 4 })
}
