import type { Coil } from './Coils.ts'

export interface Spring extends Coil {
  name: string; about: string
  /** Seconds for each step. Wonky has two, and limps. */
  beat: readonly number[]
  /** The share of its energy that's left after a step. */
  keep: number
  /** How much further or less far one push goes than another, as a share of the usual. */
  vary: number
  /** Stairs to a step. */
  reach: number
  /** Its note, in hertz. */
  note: number
  metal: boolean
}

export const SPRINGS = {
  steel: { name: 'Steel', about: 'The one everybody had. Steady.', beat: [0.95], keep: 0.9, vary: 0.15, reach: 1, radius: 0.52, wire: 0.028, turns: 22, note: 523.25, metal: true },
  rainbow: { name: 'Rainbow', about: 'Light plastic. Slow and floaty.', beat: [1.3], keep: 0.8, vary: 0.3, reach: 1, radius: 0.54, wire: 0.038, turns: 18, note: 392, metal: false },
  pocket: { name: 'Pocket', about: 'Tiny and quick. Needs you most.', beat: [0.6], keep: 0.75, vary: 0.4, reach: 1, radius: 0.34, wire: 0.022, turns: 22, note: 880, metal: true },
  brass: { name: 'Brass', about: 'Heavy. Hard to stop.', beat: [1.12], keep: 0.94, vary: 0.2, reach: 1, radius: 0.54, wire: 0.036, turns: 18, note: 293.66, metal: true },
  long: { name: 'Long', about: 'Takes two stairs at a time.', beat: [1.7], keep: 0.85, vary: 0.25, reach: 2, radius: 0.46, wire: 0.03, turns: 32, note: 349.23, metal: true },
  wonky: { name: 'Wonky', about: 'Has a kink in it, so it limps.', beat: [0.78, 1.38], keep: 0.83, vary: 0.5, reach: 1, radius: 0.5, wire: 0.03, turns: 20, note: 466.16, metal: false, kink: 0.36 },
} as const satisfies Record<string, Spring>
export type SpringId = keyof typeof SPRINGS
export const SPRING_IDS = Object.keys(SPRINGS) as SpringId[]
