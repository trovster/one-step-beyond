import type { Spring } from '../sim/Springs.ts'

const KEY = 'one-step-beyond:muted', LOUD = 1
export function readMuted() { try { return localStorage.getItem(KEY) === '1' } catch { return false } }
export function saveMuted(muted: boolean) { try { localStorage.setItem(KEY, muted ? '1' : '0') } catch { /* Storage may be disabled. */ } }

const SCALE = [0, 2, 4, 5, 7, 9, 11]
/** Down a major scale, one note for each stair since the last push, starting an octave up. */
const stepDown = (note: number, stairs: number) => { const p = 7 - Math.min(stairs, 17), octave = Math.floor(p / 7); return note * 2 ** (octave + SCALE[p - octave * 7]! / 12) }
const between = (a: number, b: number) => a + Math.random() * (b - a)

/** Nothing but the spring, all of it synthesised: coils pouring, and a note as each end lands. */
export class Sound {
  readonly ctx: AudioContext
  private master: GainNode
  private echo: ConvolverNode
  private noise: AudioBuffer

  /** Create this inside the first press: iOS only lets sound start from a touch. */
  constructor(muted = false) {
    const ctx = this.ctx = new AudioContext()
    this.master = ctx.createGain(); this.master.gain.value = muted ? 0 : LOUD
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -12; limit.ratio.value = 6
    this.master.connect(limit).connect(ctx.destination)
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const hiss = this.noise.getChannelData(0)
    for (let i = 0; i < hiss.length; i++) hiss[i] = Math.random() * 2 - 1
    // A little stairwell.
    const room = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 1.4), ctx.sampleRate)
    for (let side = 0; side < 2; side++) { const data = room.getChannelData(side); let dull = 0; for (let i = 0; i < data.length; i++) { const t = i / ctx.sampleRate; dull += ((Math.random() * 2 - 1) - dull) * (0.1 + 0.5 * Math.exp(-t * 3)); data[i] = dull * Math.exp(-t * 4.5) * 0.5 } }
    this.echo = ctx.createConvolver(); this.echo.buffer = room
    const wet = ctx.createGain(); wet.gain.value = 0.35
    this.echo.connect(wet).connect(this.master)
  }

  private burst(level: number, long: number, from: number, to = from, q = 1, after = 0, attack = 0.002) {
    const { ctx } = this, t = ctx.currentTime + after, source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain()
    source.buffer = this.noise; filter.type = 'bandpass'; filter.Q.value = q
    filter.frequency.setValueAtTime(from, t); filter.frequency.exponentialRampToValueAtTime(to, t + long)
    gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(level, t + attack); gain.gain.exponentialRampToValueAtTime(0.0006, t + long)
    source.connect(filter).connect(gain); gain.connect(this.master); gain.connect(this.echo)
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect() }
    source.start(t, Math.random() * 1.5); source.stop(t + long + 0.02)
  }
  private tone(pitch: number, long: number, level: number, after = 0, to = pitch) {
    const { ctx } = this, t = ctx.currentTime + after, osc = ctx.createOscillator(), gain = ctx.createGain()
    osc.frequency.setValueAtTime(pitch, t); osc.frequency.exponentialRampToValueAtTime(to, t + long)
    gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(level, t + 0.005); gain.gain.exponentialRampToValueAtTime(0.0006, t + long)
    osc.connect(gain); gain.connect(this.master); gain.connect(this.echo)
    osc.onended = () => { osc.disconnect(); gain.disconnect() }
    osc.start(t); osc.stop(t + long + 0.02)
  }
  /** Metal rings with the uneven overtones of a bar. Plastic is rounder and shorter. */
  private pluck({ metal }: Spring, pitch: number, level: number, after = 0) {
    this.tone(pitch, metal ? 1.1 : 0.6, level, after)
    if (metal) { this.tone(pitch * 2.76, 0.5, level * 0.22, after); this.tone(pitch * 5.4, 0.2, level * 0.09, after) } else this.tone(pitch * 2, 0.3, level * 0.3, after)
  }
  /** Coil after coil, landing on the one below. */
  private pour({ metal, turns }: Spring, long: number, level: number, after = 0) {
    const n = Math.min(16, Math.round(turns * 0.6)), pitch = metal ? 5200 : 2300
    this.burst(level * 0.5, long, pitch * 1.25, pitch * 0.7, 0.9, after, long * 0.25)
    for (let i = 0; i < n; i++) this.burst(level * between(0.6, 1.3), 0.035, pitch * between(0.85, 1.25), undefined, 5, after + long * (i + Math.random() * 0.5) / n)
  }

  setMuted(muted: boolean) { this.master.gain.setTargetAtTime(muted ? 0 : LOUD, this.ctx.currentTime, 0.04) }
  /** Stops the clock too, so nothing piles up while the tab is hidden or the game is paused. */
  setActive(active: boolean) { void (active ? this.ctx.resume() : this.ctx.suspend()).catch(() => {}) }

  tap() { this.burst(0.1, 0.04, 2600, 1800, 2) }
  /** Choosing a spring: its own note. */
  hello(spring: Spring) { this.pluck(spring, spring.note, 0.13); this.pour(spring, 0.25, 0.035, 0.03) }
  push(spring: Spring) { this.burst(0.12, 0.22, 900, 2600, 0.9, 0, 0.08); this.pour(spring, 0.3, 0.03, 0.12) }
  /** `down` is how many stairs it is from the last push, and `long` how long the coils take to follow. */
  land(spring: Spring, down: number, long: number, untidy = false) {
    this.pluck(spring, stepDown(spring.note, down), 0.15); this.tone(120, 0.09, 0.16, 0, 70)
    this.pour(spring, long, untidy ? 0.07 : 0.042, 0.02)
    if (untidy) this.burst(0.2, 0.18, 1500, 700, 0.7)
  }
  nudge(spring: Spring, down: number) { const f = stepDown(spring.note, down); this.pluck(spring, f * 1.5, 0.1); this.pluck(spring, f * 2, 0.1, 0.07); this.pluck(spring, f * 3, 0.06, 0.14) }
  wobble(spring: Spring) { this.tone(spring.note * 0.5, 0.16, 0.06, 0, spring.note * 0.42); this.pour(spring, 0.16, 0.018) }
  stop(spring: Spring) { this.pour(spring, 0.45, 0.028); this.tone(spring.note * 0.25, 0.4, 0.07) }
  bottom(spring: Spring) { ([1, 1.25, 1.5, 2] as const).forEach((k, i) => this.pluck(spring, spring.note * k, 0.13, i * 0.13)) }
  dispose() { void this.ctx.close() }
}
