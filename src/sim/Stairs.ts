import type { SpringId } from './Springs.ts'

export type Surface = 'carpet' | 'stone' | 'marble' | 'wood'
export interface Stair {
  /** Its left edge, and how far it goes to the right. */
  x: number; deep: number
  /** Its top, and how far that is below the last one. */
  y: number; drop: number
  /** A spring always stops here, however much energy it has. The top and the bottom count too. */
  rest: boolean
  /** Where a spring stands: in the middle, or by the stairs at the top and the bottom. */
  stand: number
}
export interface Staircase { name: string; about: string; surface: Surface; stairs: Stair[]; /** The spring that's waiting at the bottom. */ gift: SpringId; /** How far the stairs are from the middle, if they go round. */ round?: number }

/** An ordinary stair: how deep, and how high. */
export const DEEP = 1.45, HIGH = 0.62
/** Room for a spring between its middle and an edge. */
const EDGE = 0.72

type Size = readonly [deep: number, drop: number]
/** `count` stairs down, with a rest on some of them. `size` says how deep each one is, and how far down it is from the last. */
function flight(count: number, rests: readonly number[], size: (i: number) => Size = () => [DEEP, HIGH]): Stair[] {
  const stairs: Stair[] = []
  let x = -7, y = 0
  for (let i = 0; i <= count; i++) {
    const [usual, drop] = size(i), top = !i, bottom = i === count, deep = top ? 7 : bottom ? 9 : usual
    if (i) y -= drop
    stairs.push({ x, deep, y, drop: i ? drop : 0, rest: top || bottom || rests.includes(i), stand: top ? x + deep - EDGE : bottom ? x + EDGE + 0.02 : x + deep / 2 })
    x += deep
  }
  return stairs
}
/** The same for everyone, but uneven. From -1 to 1. */
const uneven = (i: number) => Math.sin(i * 12.9898) * 0.6 + Math.sin(i * 4.13 + 1) * 0.4
const steep: Size = [1.4, 0.84], shallow: Size = [1.62, 0.44], ordinary: Size = [DEEP, HIGH]

export const STAIRCASES = {
  home: { name: 'Home', about: 'Carpet, and all the same height.', surface: 'carpet', gift: 'rainbow', stairs: flight(26, [13]) },
  garden: { name: 'Garden', about: 'Old stone, and not quite even.', surface: 'stone', gift: 'pocket', stairs: flight(36, [12, 24], i => [DEEP + uneven(i) * 0.09, HIGH + uneven(i + 50) * 0.07]) },
  hall: { name: 'Town hall', about: 'Marble, wide and shallow.', surface: 'marble', gift: 'brass', stairs: flight(44, [15, 30], () => [1.7, 0.44]) },
  seaside: { name: 'Seaside', about: 'Down the cliff to the beach.', surface: 'wood', gift: 'long', stairs: flight(70, [14, 28, 42, 56], i => i < 14 ? ordinary : i < 28 ? steep : i < 42 ? shallow : i < 56 ? (i % 14 < 7 ? steep : shallow) : ordinary) },
  turret: { name: 'Turret', about: 'Round and round, all the way down.', surface: 'stone', gift: 'wonky', round: 4.4, stairs: flight(60, [15, 30, 45]) },
} as const satisfies Record<string, Staircase>
export type StaircaseId = keyof typeof STAIRCASES
export const STAIRCASE_IDS = Object.keys(STAIRCASES) as StaircaseId[]

/** What's left of a spring's share of energy on each surface. */
export const GRIP: Record<Surface, number> = { carpet: 0.985, stone: 1.005, marble: 1, wood: 1.005 }
/** How steep a step is. An ordinary stair is 1. */
export const slope = (run: number, drop: number) => drop / run * DEEP / HIGH
