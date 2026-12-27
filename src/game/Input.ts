/** A press that moves less than this many pixels is a tap. */
const STILL = 9
/** Only the last part of a flick counts, in milliseconds. */
const RECENT = 90

export interface Spot { x: number; y: number }
export interface Actions {
  /** A finger or the mouse goes down. */
  press(at: Spot): void
  /** It has moved: how far since the last time, and how far altogether. */
  drag(by: Spot, all: Spot): void
  /** It came up again. `speed` is in pixels a second, and there's none for a tap. */
  release(speed: Spot | undefined): void
  /** The space bar goes down, and up again. */
  hold(): void
  letGo(): void
  pause(): void
  mute(): void
  photo(): void
}

/** Taps, flicks, drags and keys. It doesn't know what any of them do. */
export class Input {
  private keys = new Set<string>()
  private pointer?: { id: number; from: Spot; moved: boolean; trail: { x: number; y: number; at: number }[] }
  private controller = new AbortController()

  /** `surface` holds the canvas and the switches that make iPhones tick, so it has to be their parent. */
  constructor(surface: HTMLElement, act: Actions) {
    const options = { signal: this.controller.signal }, once = { KeyP: act.pause, Escape: act.pause, KeyM: act.mute, KeyC: act.photo } as Record<string, () => void>
    addEventListener('keydown', e => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (once[e.code]) { if (!e.repeat) once[e.code]!() }
      // The space bar already works whichever button has the focus, and the arrows work the choices.
      else if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement) return
      else if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) { this.keys.add('Space'); act.hold() } }
      else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') { e.preventDefault(); this.keys.add(e.code) }
    }, options)
    addEventListener('keyup', e => { if (this.keys.delete(e.code) && e.code === 'Space') act.letGo() }, options)
    addEventListener('blur', () => this.drop(), options)

    surface.addEventListener('pointerdown', e => {
      if (this.pointer || e.button) return
      try { surface.setPointerCapture(e.pointerId) } catch { /* It has already gone. */ }
      const from = { x: e.clientX, y: e.clientY }
      this.pointer = { id: e.pointerId, from, moved: false, trail: [{ ...from, at: e.timeStamp }] }
      act.press(from)
    }, options)
    surface.addEventListener('pointermove', e => {
      const p = this.pointer
      if (p?.id !== e.pointerId) return
      const all = { x: e.clientX - p.from.x, y: e.clientY - p.from.y }, last = p.trail.at(-1)!
      p.moved ||= Math.hypot(all.x, all.y) > STILL
      p.trail.push({ x: e.clientX, y: e.clientY, at: e.timeStamp })
      while (p.trail.length > 2 && e.timeStamp - p.trail[0]!.at > RECENT) p.trail.shift()
      if (p.moved) act.drag({ x: e.clientX - last.x, y: e.clientY - last.y }, all)
    }, options)
    surface.addEventListener('pointerup', e => {
      const p = this.pointer
      if (p?.id !== e.pointerId) return
      this.pointer = undefined
      const first = p.trail[0]!, last = p.trail.at(-1)!, time = Math.max(12, e.timeStamp - first.at) / 1000
      act.release(p.moved ? { x: (last.x - first.x) / time, y: (last.y - first.y) / time } : undefined)
    }, options)
    for (const type of ['pointercancel', 'lostpointercapture'] as const) surface.addEventListener(type, e => { if (this.pointer?.id === e.pointerId) { this.pointer = undefined; act.release({ x: 0, y: 0 }) } }, options)
    surface.addEventListener('contextmenu', e => e.preventDefault(), options)
  }
  /** Which way the arrow keys look: 1 is down the stairs. */
  get look() { return (this.keys.has('ArrowDown') ? 1 : 0) - (this.keys.has('ArrowUp') ? 1 : 0) }
  /** Lets go of everything. */
  drop() { this.keys.clear(); this.pointer = undefined }
  dispose() { this.controller.abort() }
}
