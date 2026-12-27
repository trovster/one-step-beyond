import '@fontsource/fredoka/latin-600.css'
import './style.css'
import { COLOUR_IDS } from './game/Colours.ts'
import { Game } from './game/Game.ts'
import { SPRING_IDS } from './sim/Springs.ts'
import { STAIRCASE_IDS } from './sim/Stairs.ts'

// iOS home-screen apps under the translucent status bar can lay out one status bar short of the screen, leaving a strip at the
// bottom, and report it inconsistently. A full-screen app is the size of the screen, so when the window is full width, size the
// game from the screen (--app-h) instead of the viewport.
if ((navigator as Navigator & { standalone?: boolean }).standalone) {
  const root = document.documentElement
  root.classList.add('standalone')
  const fit = () => {
    const short = Math.min(screen.width, screen.height), long = Math.max(screen.width, screen.height), w = root.clientWidth
    root.style.setProperty('--app-h', w === short ? `${long}px` : w === long ? `${short}px` : '100%')
  }
  new ResizeObserver(fit).observe(root)
  addEventListener('load', fit)
}
// iPad Safari pinch-zooms the page whatever the viewport tag says.
for (const type of ['gesturestart', 'gesturechange']) addEventListener(type, (e) => e.preventDefault(), { passive: false })

// ?spring=brass, ?colour=red and ?stairs=garden choose for you, whether you've found them or not, and ?unlock lets you choose any of them. ?at=20 starts on that stair, ?speed=0.25 is
// slow motion, ?touch shows the hints for touch, and ?stats shows the numbers.
const params = new URLSearchParams(location.search), splash = document.getElementById('splash')!
const pick = <T extends string>(key: string, from: readonly T[]) => from.find(id => id === params.get(key))
try {
  const game = new Game(document.getElementById('app')!, {
    spring: pick('spring', SPRING_IDS), colour: pick('colour', COLOUR_IDS), stairs: pick('stairs', STAIRCASE_IDS), at: params.has('at') ? Number(params.get('at')) || 0 : undefined,
    speed: Number(params.get('speed')) || 1, stats: params.has('stats'), unlock: params.has('unlock'),
  })
  if (import.meta.env.DEV) Object.assign(window, { game })
  if (import.meta.hot) import.meta.hot.dispose(() => game.dispose())
} catch (error) {
  splash.replaceChildren('One Step Beyond needs WebGL. Turn on graphics acceleration, then reload.')
  console.error(error)
}

// Offline: sw.js (emitted by the build) precaches the whole game. Needs https or localhost.
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
