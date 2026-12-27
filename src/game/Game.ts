import { BoxGeometry, Color, DirectionalLight, Fog, Group, HemisphereLight, Mesh, MeshBasicMaterial, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, PMREMGenerator, Points, PointsMaterial, Scene, Vector3, WebGLRenderer } from 'three'
import { Haptics } from '../Haptics.ts'
import { LAND, TOP } from '../sim/Coils.ts'
import { SPRINGS, SPRING_IDS } from '../sim/Springs.ts'
import type { SpringId } from '../sim/Springs.ts'
import { DEEP, STAIRCASES, STAIRCASE_IDS } from '../sim/Stairs.ts'
import type { Stair, StaircaseId } from '../sim/Stairs.ts'
import { FIRM, GENTLE, HARD, Walk } from '../sim/Walk.ts'
import { COLOURS, COLOUR_IDS, FIRST } from './Colours.ts'
import type { ColourId } from './Colours.ts'
import { Input } from './Input.ts'
import type { Spot } from './Input.ts'
import { bend, NIGHT, slopeOf } from './Kit.ts'
import { room } from './Rooms.ts'
import { Sky } from './Sky.ts'
import { Sound, readMuted, saveMuted } from './Sound.ts'
import { SpringView } from './SpringView.ts'

export interface Options { spring?: SpringId; colour?: ColourId; stairs?: StaircaseId; /** Start on this stair, without the home screen. */ at?: number; /** 1 is the usual pace. */ speed: number; stats: boolean; /** Every spring and staircase can be chosen. */ unlock: boolean }
type State = 'home' | 'playing' | 'paused' | 'found'
interface Saved { found: SpringId[]; /** How many staircases are open. */ open: number; spring: SpringId; stairs: StaircaseId; colours: Record<SpringId, ColourId> }

const KEY = 'one-step-beyond:saved'
const STEP = 1 / 120
/** Seconds before the buttons fade, and before the spring on the home screen sets off again. */
const QUIET = 3, AGAIN = 0.9
/** The smallest part of the screen that counts as touching the spring, in pixels from its middle. */
const FINGER = 80
const PICTURE = { width: 132, height: 108 }

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)
const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const v = new Vector3()

export class Game {
  readonly renderer: WebGLRenderer
  state: State = 'home'
  walk!: Walk
  private view!: SpringView
  private gift?: SpringView
  private room?: Group
  private line: (x: number) => number = () => 0
  private saved: Saved
  private scene = new Scene()
  private camera = new PerspectiveCamera(30, 1, 0.5, 90)
  private fog = new Fog(NIGHT, 14, 34)
  private sun = new DirectionalLight('#ffd0a0', 2.1)
  private sky = new Sky()
  private input: Input
  private haptics: Haptics
  private sound?: Sound
  private muted = readMuted()
  private calm = matchMedia('(prefers-reduced-motion: reduce)')
  private coarse = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch')
  private root: HTMLElement
  private options: Options

  /** What the camera follows, how far you've looked down the stairs, and how close it is. */
  private eye = { x: 0, y: 0 }
  private look = 0
  private near = 1
  private moving = true
  /** The middle of the picture, in pixels from the middle of the screen. */
  private middle = { x: 0, y: 0 }
  private touching: 'spring' | 'stairs' | undefined
  /** Seconds that the space bar has been down. */
  private held = -1
  private glow = 0
  private waiting = 0
  private arrived = -1
  private done = { pushes: 0, nudges: 0, misses: 0 }
  private pictured = new Set<SpringId>()
  private accumulator = 0
  private last = performance.now()
  private clock = 0
  private quiet = 0
  private width = 1
  private height = 1
  private ratio = Math.min(devicePixelRatio, 2)
  private slow = { time: 0, frames: 0 }
  private shown = false
  private stats?: HTMLElement
  private lock?: WakeLockSentinel
  private controller = new AbortController()

  constructor(root: HTMLElement, options: Options) {
    this.root = root; this.options = options
    const canvas = root.querySelector('canvas')!, surface = byId('stairs'), { scene, sun } = this, { signal } = this.controller
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
    this.renderer.toneMapping = NeutralToneMapping
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = PCFShadowMap
    this.renderer.autoClear = false
    if (this.coarse) root.classList.add('touched')
    scene.fog = this.fog
    scene.environment = reflections(this.renderer); scene.environmentIntensity = 1.25
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 4; sun.shadow.normalBias = 0.02
    Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 18 })
    scene.add(sun, sun.target, new HemisphereLight('#b3a8e6', '#4a3678', 0.85))

    this.saved = read()
    const { saved } = this
    if (options.spring) saved.spring = options.spring
    if (options.stairs) saved.stairs = options.stairs
    if (options.colour) saved.colours[saved.spring] = options.colour
    this.choices(); this.build(options.at ?? 0)

    const on = (id: string, act: () => void) => byId(id).addEventListener('click', e => {
      if (e.detail) byId(id).blur() // Or the space bar would press it again.
      this.wake(); this.sound?.tap(); act()
    }, { signal })
    byId('choose').addEventListener('submit', e => { e.preventDefault(); this.wake(); this.start() }, { signal })
    on('pause', () => this.pause()); on('resume', () => this.pause()); on('top', () => this.start()); on('leave', () => this.home())
    on('onward', () => this.onward()); on('again', () => this.start()); on('choose-again', () => this.home())
    on('mute', () => this.mute()); on('photo', () => this.photo())
    this.haptics = new Haptics(surface)
    for (const id of ['pause', 'photo', 'mute']) this.haptics.button(byId(id))
    this.input = new Input(surface, {
      press: at => this.press(at), drag: (by, all) => this.drag(by, all), release: speed => this.release(speed),
      hold: () => { this.wake(); if (this.state === 'playing') { if (this.walk.ready) { this.held = 0; this.look = 0 } else this.nudge() } },
      letGo: () => { if (this.held >= 0) this.push(0.5 + this.held * 0.65); this.held = -1 },
      pause: () => { if (this.state === 'playing' || this.state === 'paused') this.pause() }, mute: () => this.mute(), photo: () => { if (this.state !== 'home') this.photo() },
    })
    for (const type of ['pointermove', 'pointerdown', 'keydown'] as const) addEventListener(type, e => {
      this.quiet = 0
      if (e instanceof PointerEvent && e.pointerType === 'touch' && !this.coarse) { this.coarse = true; root.classList.add('touched') }
    }, { signal, passive: true })
    addEventListener('blur', () => { this.held = -1; this.walk.pull = 0; this.touching = undefined }, { signal })
    document.addEventListener('visibilitychange', () => {
      this.sound?.setActive(!document.hidden && this.state !== 'paused')
      if (document.hidden && this.state === 'playing') this.pause()
      if (!document.hidden) this.stayAwake()
    }, { signal })
    byId('mute').setAttribute('aria-pressed', String(this.muted))
    if (options.stats) { this.stats = document.createElement('output'); this.stats.className = 'stats'; root.append(this.stats) }

    this.go(options.at === undefined ? 'home' : 'playing')
    const sizer = new ResizeObserver(() => { this.resize(); this.settle() })
    sizer.observe(canvas); sizer.observe(root.querySelector('.home .panel')!); signal.addEventListener('abort', () => sizer.disconnect())
    this.resize(); this.settle()
    this.renderer.setAnimationLoop(now => this.frame(now))
  }

  // Choosing

  private get stairs(): readonly Stair[] { return STAIRCASES[this.saved.stairs].stairs }
  private get round() { const s = STAIRCASES[this.saved.stairs]; return 'round' in s ? s.round : undefined }
  private get spring() { return SPRINGS[this.saved.spring] }

  /** Fills in the home screen. */
  private choices() {
    const { saved } = this, about = byId('about')
    const fill = <T extends string>(name: string, ids: readonly T[], chosen: T, make: (id: T) => { label: string; body: HTMLElement[]; locked?: string }, choose: (id: T) => void) => {
      const group = this.root.querySelector(`.${name} div`)!
      group.replaceChildren(...ids.map(id => {
        const label = document.createElement('label'), { label: words, body, locked } = make(id), input = Object.assign(document.createElement('input'), { type: 'radio', name, value: id, checked: id === chosen })
        input.setAttribute('aria-label', locked ? `${words}: ${locked}` : words)
        if (locked) { label.classList.add('locked'); input.setAttribute('aria-disabled', 'true') }
        input.addEventListener('click', e => { if (locked) { e.preventDefault(); about.textContent = locked } }, { signal: this.controller.signal })
        input.addEventListener('change', () => { if (input.checked && !locked) { this.wake(); choose(id); write(saved) } }, { signal: this.controller.signal })
        label.append(input, ...body)
        return label
      }))
    }
    const text = (words: string) => Object.assign(document.createElement('span'), { textContent: words })
    fill('springs', SPRING_IDS, saved.spring, id => {
      const picture = Object.assign(document.createElement('canvas'), PICTURE), has = this.options.unlock || saved.found.includes(id) || id === saved.spring
      picture.dataset.spring = id
      return { label: SPRINGS[id].name, body: [picture, text(has ? SPRINGS[id].name : '?')], locked: has ? undefined : `Waiting at the bottom of the ${STAIRCASES[giver(id)].name} stairs.` }
    }, id => { saved.spring = id; this.tell(); this.colour(); this.fresh(); this.sound?.hello(SPRINGS[id]) })
    fill('places', STAIRCASE_IDS, saved.stairs, id => {
      const i = STAIRCASE_IDS.indexOf(id)
      return { label: STAIRCASES[id].name, body: [text(STAIRCASES[id].name)], locked: this.options.unlock || i < saved.open || id === saved.stairs ? undefined : `Get to the bottom of the ${STAIRCASES[STAIRCASE_IDS[i - 1]!].name} stairs to open these.` }
    }, id => { saved.stairs = id; about.textContent = `${STAIRCASES[id].name}: ${STAIRCASES[id].about}`; this.sound?.tap(); this.change(() => this.build()) })
    this.colour(); this.tell(); this.pictured.clear()
  }
  private colour() {
    const { saved } = this, group = this.root.querySelector('.colours div')!
    group.replaceChildren(...COLOUR_IDS.map(id => {
      const label = document.createElement('label'), swatch = document.createElement('span'), input = Object.assign(document.createElement('input'), { type: 'radio', name: 'colours', value: id, checked: id === saved.colours[saved.spring] })
      input.setAttribute('aria-label', COLOURS[id].name); swatch.style.background = COLOURS[id].ink
      input.addEventListener('change', () => { this.wake(); this.sound?.tap(); saved.colours[saved.spring] = id; this.view.paint(id); this.pictured.delete(saved.spring); write(saved) }, { signal: this.controller.signal })
      label.append(input, swatch)
      return label
    }))
  }
  private tell() { byId('about').textContent = `${this.spring.name}: ${this.spring.about}` }

  /** Puts up the chosen stairs, with the chosen spring on them. */
  private build(at = 0) {
    this.room?.removeFromParent()
    this.room?.traverse(o => { if (o instanceof Mesh || o instanceof Points) { o.geometry.dispose(); o.material.dispose() } })
    this.room = room(this.saved.stairs); this.line = slopeOf(this.stairs)
    this.sky.show(this.saved.stairs)
    this.scene.add(this.room)
    this.fresh(at)
    this.renderer.compile(this.scene, this.camera)
  }
  /** A new start for the spring. */
  private fresh(at = 0) {
    const { saved } = this
    this.walk = new Walk(this.spring, this.stairs, STAIRCASES[saved.stairs].surface, at)
    if (this.view?.id !== saved.spring) { this.view?.dispose(); this.view = new SpringView(saved.spring, saved.colours[saved.spring]); this.scene.add(this.view.mesh) }
    this.gift?.dispose(); this.gift = undefined
    const { gift } = STAIRCASES[saved.stairs]
    if (!saved.found.includes(gift)) { this.gift = new SpringView(gift, FIRST[gift]); this.scene.add(this.gift.mesh); this.wave() }
    this.arrived = this.held = -1; this.waiting = 0; this.touching = undefined
    this.settle()
  }
  /** The camera goes straight to the spring. */
  private settle() { this.look = 0; this.near = this.back; this.eye = this.walk.middle; const { x, y } = this.free(); this.middle = { x, y } }
  /** The spring that's waiting at the bottom sways a little. */
  private wave() {
    const end = this.stairs.at(-1)!
    this.gift?.pose({ run: 1, drop: 0, back: 1, last: 0 }, { t: TOP, settle: 0.9, lean: this.calm.matches ? 0 : 0.13 * Math.sin(this.clock * 2.2), shake: 0 }, false, end.stand + 1.6, end.y, this.round)
  }

  // Playing

  private start() { this.change(() => { this.fresh(); this.go('playing') }) }
  private home() { this.change(() => { this.choices(); this.fresh(); this.go('home') }) }
  /** On to the next staircase, with the spring that was just found. */
  private onward() {
    const { saved } = this, next = STAIRCASE_IDS[STAIRCASE_IDS.indexOf(saved.stairs) + 1], { gift } = STAIRCASES[saved.stairs]
    if (this.found) saved.spring = gift
    if (next) saved.stairs = next
    write(saved)
    this.change(() => { this.choices(); this.build(); this.go('playing') })
  }
  private push(power: number) {
    if (this.state !== 'playing' || !this.walk.push(power)) return
    this.look = 0; this.done.pushes++
    this.haptics.play([18])
  }
  private nudge() {
    if (this.walk.nudge()) { this.done.nudges++; this.done.misses = 0; this.haptics.play([14]) } else if (this.walk.doing === 'walking') this.done.misses++
  }
  private press(at: Spot) {
    this.wake()
    if (this.state !== 'playing') return
    // While it walks a press is a nudge, straight away: it's all about the timing.
    if (!this.walk.ready) { this.touching = undefined; this.nudge(); return }
    const box = this.renderer.domElement.getBoundingClientRect(), { x, stair } = this.walk
    v.set(x, stair.y + this.spring.turns * this.spring.wire, 0)
    if (this.round) bend(this.round, v)
    const size = this.height / 2 / Math.tan(this.camera.fov * Math.PI / 360) / v.distanceTo(this.camera.position)
    v.project(this.camera)
    const away = Math.hypot(at.x - box.left - (v.x + 1) / 2 * this.width, at.y - box.top - (1 - v.y) / 2 * this.height)
    this.touching = away < Math.max(FINGER, size * 1.3) ? 'spring' : 'stairs'
  }
  private drag(by: Spot, all: Spot) {
    if (this.state !== 'playing' || !this.walk.ready) return
    if (this.touching === 'spring') this.walk.pull = clamp((all.x + all.y * 0.35) / 130, -0.35, 1)
    else if (this.touching === 'stairs') {
      const { x } = this.walk, end = this.stairs.at(-1)!
      this.look = clamp(this.look - by.x * this.across / this.width * 1.15, -x - 3, end.x + 4 - x)
    }
  }
  private release(speed: Spot | undefined) {
    const { touching, walk } = this, { pull } = walk
    this.touching = undefined
    if (this.state !== 'playing' || !touching || !walk.ready) return
    if (!speed) { if (touching === 'spring' || !this.look) this.push(GENTLE); return }
    if (touching !== 'spring') return
    // A quick finger is a hard push. Letting go with the top hanging over the edge is a gentle one.
    const fast = speed.x * 0.93 + speed.y * 0.37
    if (fast > 130) this.push(clamp(GENTLE + 0.514 * Math.log10(fast / 300), 0.45, 1.4))
    else if (pull > 0.5) this.push(GENTLE)
    else { walk.shake = Math.min(1, Math.abs(pull) * 2); walk.pull = 0 }
  }
  private happen() {
    const { walk, state } = this, playing = state === 'playing' || state === 'found', { sound } = this
    for (const { type, stair } of walk.read()) {
      if (type === 'nudge') this.glow = 1
      if (type === 'bottom' && state === 'playing') this.arrived = 0
      if (!playing || !sound) continue
      const down = this.down(stair)
      if (type === 'push') sound.push(this.spring)
      else if (type === 'land' || type === 'hop') sound.land(this.spring, down, walk.beat * (1 - LAND), type === 'hop')
      else if (type === 'nudge') sound.nudge(this.spring, down)
      else if (type === 'wobble') sound.wobble(this.spring)
      else if (type === 'stop') sound.stop(this.spring)
      else if (type === 'bottom') { sound.stop(this.spring); sound.bottom(this.spring) }
    }
  }
  /** Stairs since the last rest, for the note. */
  private down(stair: number) { let from = stair - 1; while (from > 0 && !this.stairs[from]!.rest) from--; return stair - from }

  /** Whether the spring at the bottom is a new one. */
  private found = false
  private arrive() {
    const { saved } = this, here = STAIRCASES[saved.stairs], i = STAIRCASE_IDS.indexOf(saved.stairs), next = STAIRCASE_IDS[i + 1], opened = !!next && saved.open < i + 2
    this.found = !saved.found.includes(here.gift)
    if (this.found) { saved.found.push(here.gift); this.glow = 1 }
    if (opened) saved.open = i + 2
    write(saved)
    const gift = SPRINGS[here.gift], all = saved.found.length === SPRING_IDS.length
    byId('found-title').textContent = this.found ? `You found ${gift.name}!` : 'All the way down.'
    byId('found-about').textContent = [this.found && gift.about, opened && `The ${STAIRCASES[next].name} stairs are open.`, this.found && all && 'That’s every spring.'].filter(Boolean).join(' ') || 'One step beyond, and you’d be through the floor.'
    byId('onward').textContent = next ? (this.found ? `Take ${gift.name} to the ${STAIRCASES[next].name}` : `On to the ${STAIRCASES[next].name}`) : this.found ? `Walk ${gift.name} down` : 'Down once more'
    byId('again').hidden = !next && !this.found
    this.go('found')
    byId('onward').focus({ preventScroll: true })
  }

  // Everything around the game

  private go(state: State) {
    this.state = state; this.root.dataset.state = state; this.quiet = 0
    if (state === 'paused') this.haptics.stop()
    this.input?.drop()
    if (state !== 'paused' && state !== 'found') (document.activeElement as HTMLElement | null)?.blur()
    if (state === 'home') this.settle()
    this.hint(); this.stayAwake()
  }
  /** Goes dark, changes something, and comes back. */
  private change(what: () => void) {
    const curtain = this.root.querySelector('.curtain')!
    if (curtain.classList.contains('on')) return
    curtain.classList.add('on')
    setTimeout(() => { what(); requestAnimationFrame(() => requestAnimationFrame(() => curtain.classList.remove('on'))) }, 260)
  }
  /** Starts the sound. iOS only allows it during a press. */
  private wake() {
    try { this.sound ??= new Sound(this.muted); this.sound.setActive(true) } catch { /* Sound is optional. */ }
  }
  private pause() {
    if (this.state === 'paused') { this.go('playing'); return }
    if (this.state !== 'playing') return
    this.held = -1; this.walk.pull = 0; this.touching = undefined
    this.go('paused')
    this.root.classList.remove('quiet')
    this.sound?.setActive(false)
    void this.lock?.release()
    byId('resume').focus({ preventScroll: true })
  }
  private mute() {
    this.muted = !this.muted
    saveMuted(this.muted); this.sound?.setMuted(this.muted); byId('mute').setAttribute('aria-pressed', String(this.muted))
  }
  /** Saves the view. The lettering and buttons aren't on the canvas, so they stay out of the picture. */
  private photo() {
    // Draw the same frame again, because the browser empties the canvas once it has been shown.
    this.paint()
    this.renderer.domElement.toBlob(blob => { if (blob) void save(blob) })
    const flash = this.root.querySelector('.flash')!
    flash.classList.add('on'); setTimeout(() => flash.classList.remove('on'), 60)
  }
  private stayAwake() {
    if (this.state !== 'playing' || (this.lock && !this.lock.released)) return
    navigator.wakeLock?.request('screen').then(lock => { this.lock = lock }, () => {})
  }
  private hint() {
    const { done, walk, coarse } = this
    let text = ''
    if (this.state === 'playing') {
      if (walk.ready && !done.pushes) text = coarse ? 'Flick the spring down the stairs' : 'Flick the spring with the mouse, or hold Space and let go'
      else if (walk.ready && done.pushes < 4 && walk.doing === 'resting' && this.quiet > 0.6) text = 'It stopped. Give it another push'
      else if (walk.doing === 'walking' && walk.steps > 2 && done.nudges < 2) text = done.misses > 2 ? 'Wait for it… just as it lands' : `${coarse ? 'Tap' : 'Click, or press Space,'} as it lands to keep it going`
    }
    const hint = byId('hint')
    if (text && hint.textContent !== text) hint.textContent = text
    hint.classList.toggle('off', !text)
  }

  /** The middle of the part of the screen that's free for the spring, in pixels from the middle. */
  private free() {
    const { width, height } = this
    if (this.state !== 'home' && this.state !== 'found') return { x: 0, y: 0 }
    const box = this.renderer.domElement.getBoundingClientRect(), panel = this.root.querySelector(`.${this.state} .panel`)!.getBoundingClientRect(), title = this.root.querySelector('.home header')!.getBoundingClientRect(), home = this.state === 'home'
    if (width > height) { const left = home && height < 520 ? title.right - box.left : 0; return { x: (left + panel.left - box.left) / 2 - width / 2, y: 0 } }
    return { x: 0, y: ((home ? title.bottom - box.top : 0) + panel.top - box.top) / 2 - height / 2 }
  }
  private resize() {
    const { clientWidth, clientHeight } = this.renderer.domElement
    if (!clientWidth || !clientHeight) return
    this.width = clientWidth; this.height = clientHeight
    this.renderer.setPixelRatio(Math.min(this.ratio, 2560 / this.width))
    this.renderer.setSize(this.width, this.height, false)
  }
  /** Draws fewer pixels if the device can't keep up. */
  private pace(ms: number) {
    const s = this.slow
    if (ms > 250) { s.time = s.frames = 0; return }
    s.time += ms; s.frames++
    if (s.time < 2000) return
    if (s.time / s.frames > 20 && this.ratio > 1) { this.ratio = Math.max(1, this.ratio - 0.25); this.resize() }
    s.time = s.frames = 0
  }

  // Every frame

  private frame(now: number) {
    const ms = now - this.last
    this.last = now
    if (this.state === 'paused') return
    this.pace(ms)
    this.tick(Math.min(0.1, ms / 1000))
    if (this.stats) {
      const { triangles, calls } = this.renderer.info.render, { walk } = this
      this.stats.textContent = `${(1000 / ms).toFixed(0)} fps  ${this.renderer.domElement.width}×${this.renderer.domElement.height}  ${(triangles / 1000).toFixed(0)}k tris  ${calls} calls\n${walk.doing} ${walk.at}  energy ${walk.energy.toFixed(2)}`
    }
  }
  /** Moves everything on, and draws it. */
  tick(dt: number) {
    const { walk } = this, playing = this.state === 'playing'
    this.clock += dt; this.quiet += dt
    if (this.held >= 0) {
      this.held += dt
      const power = 0.5 + this.held * 0.65
      walk.pull = -0.4 * Math.min(1, this.held / 0.8)
      if (power > HARD) walk.shake = Math.max(walk.shake, 0.5) // That's too hard, and it shows.
    }
    for (this.accumulator += dt * this.options.speed; this.accumulator >= STEP; this.accumulator -= STEP) walk.step(STEP)
    if (this.state === 'home' && !this.calm.matches) {
      // It walks by itself, so that you can see what each one is like.
      if (walk.doing === 'resting') this.waiting += dt; else this.waiting = 0
      if (this.waiting > AGAIN) { if (walk.finished) { this.waiting = -9; this.change(() => this.fresh()) } else { walk.push(FIRM); this.waiting = 0 } }
    }
    this.happen()
    if (this.arrived >= 0 && playing && (this.arrived += dt) > 1.3) { this.arrived = -1; this.arrive() }
    this.root.classList.toggle('quiet', playing && this.quiet > QUIET)
    this.hint()
    this.draw(dt)
  }

  private draw(dt: number) {
    const { walk, view, round } = this
    this.glow *= Math.exp(-3.5 * dt); view.glow = this.glow
    view.pose(walk.going, walk.pose(), walk.swapped, walk.x, walk.stair.y, round)
    if (this.gift && walk.at > this.stairs.length - 14) { this.wave(); this.gift.glow = 0.25 + 0.25 * Math.sin(this.clock * 3) }
    this.pictures()
    this.shoot(dt)
    this.paint()
    if (!this.shown) { this.shown = true; byId('splash').classList.add('done') }
  }
  private paint() {
    const { renderer } = this
    renderer.setClearColor(NIGHT, 1); renderer.clear()
    this.sky.draw(renderer, this.width / this.height, clamp(this.eye.x / this.stairs.at(-1)!.x, 0, 1))
    renderer.render(this.scene, this.camera)
  }
  /** How much of the stairs fits across the screen: about three in portrait, and seven in landscape. It's further away between the logo and the choices on a phone on its side. */
  private get across() { return lerp(3.3, 7, clamp((this.width / this.height - 0.46) / 1.4, 0, 1)) * DEEP * this.near * (this.state === 'home' && this.width > this.height && this.height < 520 ? 1235 / this.width : 1) }

  /** Long needs more room, most of all under the logo. */
  private get back() { return this.spring.reach === 1 ? 1 : this.state === 'home' ? 1.6 : 1.22 }

  private shoot(dt: number) {
    const { camera, eye, walk, round, width, height, middle } = this, goal = walk.middle, still = walk.doing === 'resting' || walk.doing === 'settling'
    if (this.input.look && walk.ready && this.state === 'playing') { const end = this.stairs.at(-1)!; this.look = clamp(this.look + this.input.look * dt * 6, -walk.x - 3, end.x + 4 - walk.x) }
    if (this.look) { goal.x += this.look; goal.y += this.line(goal.x) - this.line(goal.x - this.look) }
    if (this.state === 'found' && this.gift) goal.x += 0.8 // Between the two of them.
    // With reduced motion it waits until the spring is nearly out of the middle, and then moves over slowly.
    const far = Math.abs(goal.x - eye.x)
    if (this.calm.matches) this.moving = far > 1.7 || (this.moving && far > 0.05)
    const k = this.calm.matches ? (this.moving ? ease(1.6, dt) : 0) : ease(this.look ? 9 : 5, dt)
    eye.x += (goal.x - eye.x) * k; eye.y += (goal.y - eye.y) * k
    this.near = this.calm.matches ? this.back : lerp(this.near, (still && this.state === 'playing' && !this.look ? 0.9 : 1) * this.back, ease(1.6, dt))
    const want = this.free()
    middle.x += (want.x - middle.x) * ease(4, dt); middle.y += (want.y - middle.y) * ease(4, dt)

    const aspect = camera.aspect = width / height, across = this.across, { x, y } = eye, turn = round ? x / round : 0, sin = Math.sin(turn), cos = Math.cos(turn)
    let away: number
    if (round) {
      // From the far side of the turret, across the middle and down at the spring.
      const back = 2.7, up = 2.5
      away = Math.hypot(round + back, up)
      camera.fov = clamp(Math.atan(across / 2 / away / aspect) * 360 / Math.PI, 24, 78)
      camera.position.set(-sin * back, y + up, cos * back)
      camera.lookAt(v.set(sin * round, y + 0.7, -cos * round))
    } else {
      camera.fov = 30
      away = across / 2 / Math.tan(Math.PI / 12) / aspect
      camera.position.set(x + away * 0.22, y + 0.7 + away * 0.3, away * 0.92)
      camera.lookAt(v.set(x + 0.15, y + 0.62, 0))
    }
    camera.setViewOffset(width, height, -middle.x, -middle.y, width, height)
    this.fog.near = away + (round ? 1.5 : 5); this.fog.far = away + (round ? 13 : 26)
    // The light turns with the stairs, so the shadows always fall the same way.
    const { sun } = this, at = sun.target.position.set(x, y, 0)
    if (round) bend(round, at)
    sun.position.set(-3 * cos - 4.5 * sin, 7, -3 * sin + 4.5 * cos).add(at)
    // The size of a glow doesn't know about the lens.
    this.room?.traverse(o => { if (o instanceof Points && o.material instanceof PointsMaterial) o.material.size = 2.1 / Math.tan(camera.fov * Math.PI / 360) })
  }

  /** Little pictures of the springs, drawn with the same renderer. */
  private pictures() {
    if (this.state !== 'home') return
    for (const picture of this.root.querySelectorAll<HTMLCanvasElement>('.springs canvas')) {
      const id = picture.dataset.spring as SpringId
      if (this.pictured.has(id)) continue
      this.pictured.add(id)
      const { renderer, scene } = this, view = new SpringView(id, this.saved.colours[id]), stage = new Scene(), camera = new PerspectiveCamera(20, PICTURE.width / PICTURE.height, 1, 40), { radius } = SPRINGS[id], light = new DirectionalLight('#ffe0c0', 2)
      const run = SPRINGS[id].reach * 0.45 + radius * 2.1
      view.pose({ run, drop: 0, back: run, last: 0 }, { t: 0.82, settle: 0, lean: 0, shake: 0 }, false, -run / 2, 0)
      stage.environment = scene.environment; stage.environmentIntensity = 1.3; light.position.set(-3, 6, 5); stage.add(view.mesh, light)
      const size = id === 'pocket' ? 7.2 : 5 + run * 1.5
      camera.position.set(size * 0.1, size * 0.45, size); camera.lookAt(0, SPRINGS[id].turns * SPRINGS[id].wire * 0.72, 0)
      renderer.setPixelRatio(1); renderer.setSize(PICTURE.width, PICTURE.height, false); renderer.setClearColor(0, 0); renderer.clear()
      renderer.render(stage, camera)
      const g = picture.getContext('2d')!
      g.clearRect(0, 0, PICTURE.width, PICTURE.height); g.drawImage(renderer.domElement, 0, 0)
      view.dispose()
      this.resize()
    }
  }

  dispose() {
    this.controller.abort(); this.renderer.setAnimationLoop(null)
    this.input.dispose(); this.sound?.dispose(); void this.lock?.release(); this.stats?.remove(); this.view.dispose(); this.gift?.dispose(); this.renderer.dispose()
  }
}

/** The staircase that has this spring at the bottom. */
const giver = (id: SpringId) => STAIRCASE_IDS.find(s => STAIRCASES[s].gift === id) ?? 'home'

function read(): Saved {
  const fresh: Saved = { found: ['steel'], open: 1, spring: 'steel', stairs: 'home', colours: { ...FIRST } }
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>, found = SPRING_IDS.filter(id => id === 'steel' || (Array.isArray(kept.found) && kept.found.includes(id))), open = clamp(Math.floor(Number(kept.open)) || 1, 1, STAIRCASE_IDS.length)
    return {
      found, open, spring: found.find(id => id === kept.spring) ?? 'steel', stairs: STAIRCASE_IDS.slice(0, open).find(id => id === kept.stairs) ?? 'home',
      colours: Object.fromEntries(SPRING_IDS.map(id => [id, COLOUR_IDS.find(c => c === kept.colours?.[id]) ?? FIRST[id]])) as Saved['colours'],
    }
  } catch { return fresh }
}
function write(saved: Saved) { try { localStorage.setItem(KEY, JSON.stringify(saved)) } catch { /* Storage may be disabled. */ } }

async function save(blob: Blob) {
  const file = new File([blob], 'one-step-beyond.png', { type: blob.type })
  // On an iPhone or iPad only the share sheet can save to Photos.
  if ('standalone' in navigator && navigator.maxTouchPoints > 1 && navigator.canShare?.({ files: [file] })) {
    try { return await navigator.share({ files: [file] }) } catch (error) { if ((error as Error).name === 'AbortError') return }
  }
  const url = URL.createObjectURL(file)
  Object.assign(document.createElement('a'), { href: url, download: file.name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** What the springs reflect: a dark violet room with a warm lamp, a cool window and a pale ceiling. */
function reflections(renderer: WebGLRenderer) {
  const place = new Scene(), box = new BoxGeometry()
  place.background = new Color('#6a5aa8')
  for (const [colour, power, x, y, z, wide, high, deep] of [['#ffd6a0', 9, -5, 4, 3, 1, 4, 4], ['#ffffff', 5, 0, 7, 1, 5, 0.5, 3], ['#8fa2ff', 5, 6, 2, -1, 0.5, 5, 3], ['#ff9a50', 3, 1, 1, 7, 6, 0.6, 0.5]] as const) {
    const lamp = new Mesh(box, new MeshBasicMaterial({ color: new Color(colour).multiplyScalar(power) }))
    lamp.position.set(x, y, z); lamp.scale.set(wide, high, deep); place.add(lamp)
  }
  const maker = new PMREMGenerator(renderer), { texture } = maker.fromScene(place, 0.03)
  maker.dispose()
  return texture
}
