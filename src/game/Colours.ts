import { Color } from 'three'
import type { SpringId } from '../sim/Springs.ts'

export const COLOURS = {
  silver: { name: 'Silver', ink: '#eef1fa' }, gold: { name: 'Gold', ink: '#ffc247' }, orange: { name: 'Orange', ink: '#ff8420' }, red: { name: 'Red', ink: '#ff4238' },
  pink: { name: 'Pink', ink: '#ff4fa6' }, violet: { name: 'Violet', ink: '#8f5bff' }, blue: { name: 'Blue', ink: '#2c8cff' }, green: { name: 'Green', ink: '#4fd84a' },
} as const
export type ColourId = keyof typeof COLOURS
export const COLOUR_IDS = Object.keys(COLOURS) as ColourId[]

/** What each spring looks like until you change it. */
export const FIRST: Record<SpringId, ColourId> = { steel: 'silver', rainbow: 'pink', pocket: 'green', brass: 'gold', long: 'blue', wonky: 'violet' }

const HUES = ['#ff2f8e', '#ff4a3d', '#ff9a1f', '#ffdc2e', '#5fdc3f', '#1fc8c0', '#2c8cff', '#7a4dff', '#d63cf0']
const BEGIN: Record<ColourId, number> = { silver: 0, pink: 0, red: 1, orange: 2, gold: 3, green: 4, blue: 6, violet: 7 }

/** The colour at any point along a spring, from 0 to 1. Rainbow goes through all of them, starting with yours. */
export function dye(spring: SpringId, colour: ColourId) {
  const plain = new Color(COLOURS[colour].ink)
  if (spring !== 'rainbow') return () => plain
  const mixed = new Color(), other = new Color(), pale = colour === 'silver' ? 0.45 : 0
  return (at: number) => {
    const p = BEGIN[colour] + at * (HUES.length - 1), i = Math.floor(p)
    return mixed.set(HUES[i % HUES.length]!).lerp(other.set(HUES[(i + 1) % HUES.length]!), p - i).lerp(other.set('#ffffff'), pale)
  }
}
