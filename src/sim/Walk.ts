import { LAND, TOP } from './Coils.ts'
import type { Pose, Step } from './Coils.ts'
import type { Spring } from './Springs.ts'
import { GRIP, slope } from './Stairs.ts'
import type { Stair, Surface } from './Stairs.ts'

/** The energy that an ordinary stair gives back, and the least that takes a spring down another one. */
const LEVEL = 0.2, NEED = 0.3
/** A gentle push, a firm one, and the point where it's too hard. */
export const GENTLE = 0.6, FIRM = 1, HARD = 1.15
/** What's left after a push that was too hard. */
const UNTIDY = 0.45
/** Stairs from a push to a rest, more or less, however well it's nudged. */
const REST = 24
/** What a nudge gives, and how long before and after a landing still counts, in seconds. */
const NUDGE = 0.15, EARLY = 0.17, LATE = 0.22
/** Seconds to lean back and go, and to settle. */
const WIND = 0.32, SETTLE = 1.1

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const ease = (t: number) => t * t * (3 - 2 * t)

export type Happening = 'push' | 'land' | 'hop' | 'nudge' | 'wobble' | 'stop' | 'bottom'
export interface Event { type: Happening; stair: number; strength: number }
type Doing = 'resting' | 'starting' | 'walking' | 'stopping' | 'settling'

/** One spring on its way down one staircase. It only ever has its energy to think about: Coils.ts draws the rest. */
export class Walk {
  doing: Doing = 'resting'
  /** The stair the planted end is on, and where along it. */
  at: number
  x: number
  /** The stair the free end is going to. */
  to: number
  /** The stair it was last pushed from. */
  from: number
  /** From 0 to 1 through a step. */
  t = TOP
  energy = 0
  swapped = false
  /** How far you're pulling the top over before you let go: right is positive. */
  pull = 0
  /** Shaking from a nudge, fading away. */
  shake = 0
  /** Steps since the last push. */
  steps = 0
  readonly events: Event[] = []
  private spring: Spring
  private stairs: readonly Stair[]
  private surface: Surface
  private back = 1
  private last = 0
  private clock = 0
  private hard = false
  /** How far this push goes: 1 is the usual. */
  private luck = 1
  /** The stair where it stops, however much energy it has. */
  private rest = 0
  private nudged = false
  private lean = 0
  private leaning = 0

  constructor(spring: Spring, stairs: readonly Stair[], surface: Surface, at = 0) {
    this.spring = spring; this.stairs = stairs; this.surface = surface
    this.at = this.to = this.from = clamp(Math.round(at), 0, stairs.length - 1); this.x = this.stair.stand
  }

  get stair() { return this.stairs[this.at]! }
  get finished() { return this.at === this.stairs.length - 1 }
  /** Waiting for a push. */
  get ready() { return !this.finished && (this.doing === 'resting' || this.doing === 'settling') }
  /** Seconds for the step it's on. A tired spring takes a little longer. */
  get beat() { return this.spring.beat[(this.at + (this.swapped ? 1 : 0)) % this.spring.beat.length]! * (1 + 0.3 * (1 - clamp(this.energy)) ** 2) * (this.hard ? 1.2 : 1) }

  /** Sets it off. False if it isn't waiting for one. `chance` is from 0 to 1, and 0.5 goes the usual way. */
  push(power: number, chance = Math.random()) {
    if (!this.ready) return false
    this.luck = 1 + this.spring.vary * (2 * chance - 1)
    this.from = this.at; this.rest = Math.min(this.stairs.length - 1, this.at + Math.round(REST * this.luck))
    this.hard = power > HARD
    this.energy = clamp(power, NEED, FIRM); this.steps = 0
    this.leaning = this.lean + this.pull; this.pull = 0
    this.aim(); this.begin('starting'); this.t = TOP
    this.say('push', power)
    return true
  }
  /** A tap while it walks. True if it came as the spring landed. */
  nudge() {
    const since = (this.t - LAND) * this.beat
    if (this.doing === 'walking' && since > -EARLY && since < LATE && !this.nudged) {
      this.nudged = true; this.shake = 0.7
      this.energy = Math.min(FIRM, this.energy + NUDGE)
      this.say('nudge', 1 - Math.abs(since) / LATE)
      return true
    }
    this.shake = 1
    this.say('wobble', 0.5)
    return false
  }

  step(dt: number) {
    this.clock += dt; this.shake *= Math.exp(-4 * dt)
    if (this.doing === 'starting') {
      if (this.clock >= WIND) this.begin('walking')
    } else if (this.doing === 'walking') this.walk(dt)
    else if (this.doing === 'stopping') {
      // It comes up more and more slowly, and only just doesn't go over.
      const k = clamp(this.clock / (this.beat * TOP * 1.5))
      this.t = TOP * (1.5 * k - 0.5 * k ** 3)
      if (k >= 1) { this.t = TOP; this.begin('settling'); this.say(this.finished ? 'bottom' : 'stop', 1) }
    } else if (this.doing === 'settling' && this.clock >= SETTLE) this.begin('resting')
  }
  private walk(dt: number) {
    const before = this.t, there = this.stairs[this.to]!
    this.t += dt / this.beat
    if (before < LAND && this.t >= LAND) { this.steps++; this.say(this.hard ? 'hop' : 'land', this.energy, this.to) }
    if (this.t < 1) return
    // The coils have all gone across, and the ends swap over.
    const over = this.t - 1, run = there.stand - this.x, drop = this.stair.y - there.y, keep = (this.spring.keep * GRIP[this.surface]) ** (1 / this.luck)
    this.energy = this.hard ? UNTIDY : this.energy * keep + (1 - keep) * LEVEL * slope(run, drop)
    this.back = run; this.last = drop; this.at = this.to; this.x = there.stand
    this.swapped = !this.swapped; this.nudged = this.hard = false
    this.t = over
    if (this.at === this.rest || this.energy < NEED) { this.energy = 0; this.t = 0; this.begin('stopping') } else this.aim()
  }
  /** The next stair for the free end. It never goes past its rest. */
  private aim() {
    const reach = this.hard ? Math.max(2, this.spring.reach) : this.spring.reach
    this.to = this.at + 1
    while (this.to < this.at + reach && this.to < this.rest) this.to++
  }
  private begin(doing: Doing) { this.doing = doing; this.clock = 0 }
  private say(type: Happening, strength: number, stair = this.at) { this.events.push({ type, stair, strength }) }
  /** Everything that has happened since the last time. */
  read() { return this.events.splice(0) }

  /** The step it's taking, for the coils. */
  get going(): Step {
    const there = this.stairs[this.to]!
    return this.to === this.at ? { run: 1, drop: 0, back: this.back, last: this.last } : { run: there.stand - this.x, drop: this.stair.y - there.y, back: this.back, last: this.last }
  }
  pose(): Pose {
    const { clock, t, shake, pull } = this
    let lean = 0, settle = 0
    if (this.doing === 'starting') {
      const k = clock / WIND
      settle = 1 - ease(k); lean = this.leaning * (1 - ease(k)) - 0.3 * Math.sin(Math.PI * k) * (1 - 0.5 * k)
    } else if (this.doing === 'settling') {
      // It sways over the edge, thinks better of it, and sinks into a stack.
      settle = 1 - Math.exp(-6 * clock) * Math.abs(Math.cos(clock * 9)); lean = 0.42 * Math.exp(-4.2 * clock) * Math.sin(clock * 8.5)
    } else if (this.doing === 'resting') { settle = 1; lean = pull + shake * 0.16 * Math.sin(clock * 22) }
    this.lean = this.doing === 'settling' ? lean : 0
    // A stack can't lean without opening a little.
    return { t, settle: settle * (1 - Math.min(0.75, Math.abs(lean) * 0.75)), lean, shake }
  }
  /** Where the middle of it is, moving at one steady pace while it walks. The camera follows this. */
  get middle() {
    const { run, drop, back, last } = this.going, k = this.doing === 'walking' || this.doing === 'stopping' ? this.t - TOP : 0
    return { x: this.x + k * (k < 0 ? back : run), y: this.stair.y - k * (k < 0 ? last : drop) }
  }
}
