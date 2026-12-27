import { BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, ConeGeometry, CylinderGeometry, DodecahedronGeometry, IcosahedronGeometry, Matrix4, PlaneGeometry, SphereGeometry, TorusGeometry } from 'three'
import type { Group } from 'three'
import { STAIRCASES } from '../sim/Stairs.ts'
import type { Stair, StaircaseId } from '../sim/Stairs.ts'
import { Kit } from './Kit.ts'

const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
/** The same numbers every time, so that a place never changes. */
const chance = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
const pick = <T>(from: readonly T[], at: number) => from[((Math.floor(at) % from.length) + from.length) % from.length]!
/** The wall is this far behind the middle of the stairs. */
const WALL = -1.55
const MOON = '#fff0c4', OUTSIDE = '#3440b8', FLAME = '#ff8a24', CORE = '#ffe08a'

interface Steps { tread: string | readonly string[]; side: string; /** How far down the side goes. */ under: number; lip?: string; runner?: string; planks?: boolean; /** The widest piece, so that the top and the bottom can go round a turret. */ piece?: number }
function steps(kit: Kit, stairs: readonly Stair[], { tread, side, under, lip, runner, planks, piece = 99 }: Steps) {
  stairs.forEach((s, i) => {
    const colour = typeof tread === 'string' ? tread : pick(tread, i * 7 + i * i), x = s.x + s.deep / 2, top = runner ? 0.025 : 0
    if (planks) {
      const n = Math.max(3, Math.round(s.deep / 0.5)), wide = (s.deep + 0.08) / n
      for (let k = 0; k < n; k++) kit.box(s.x + (k + 0.5) * wide, s.y - 0.055, 0, wide - 0.035, 0.11, 3, pick(tread as readonly string[], i * 3 + k * 5 + k * k), { bevel: 0.02 })
      for (const z of [-1.25, 1.25]) kit.box(x, s.y - 0.23, z, s.deep + 0.1, 0.24, 0.14, side)
    } else {
      const n = Math.ceil(s.deep / piece), wide = s.deep / n
      for (let k = 0; k < n; k++) {
        const at = s.x + (k + 0.5) * wide
        kit.box(at + 0.03, s.y - 0.065 - top, 0, wide + 0.06, 0.13, 3, colour, { bevel: 0.035 })
        // Underneath it follows the slope, so there are no gaps to see through from below.
        const block = new BoxGeometry(wide, under, 2.86, 1, Math.ceil(under / 0.8), 1), p = block.getAttribute('position')
        for (let j = 0; j < p.count; j++) p.setY(j, p.getY(j) + (0.5 - p.getY(j) / under) * (kit.line(at + p.getX(j)) - s.y))
        kit.put(block, side, at, s.y - 0.13 - under / 2, 0)
      }
      if (lip) kit.box(s.x + s.deep + 0.055, s.y - 0.065 - top, 0, 0.03, 0.05, 2.9, lip)
    }
    if (!runner) return
    const down = stairs[i + 1]?.drop ?? 0
    kit.box(x + 0.05, s.y - 0.0125, 0, s.deep + 0.06, 0.025, 1.9, runner)
    if (down) kit.box(s.x + s.deep + 0.07, s.y - down / 2, 0, 0.03, down, 1.9, runner)
  })
}
/** Calls back at every stair that's `every` along, with the middle of it. */
function along(stairs: readonly Stair[], every: number, first: number, each: (x: number, y: number, i: number) => void) {
  for (let i = first; i < stairs.length; i += every) { const s = stairs[i]!; each(!i ? s.x + s.deep - 2 : s.x + s.deep / 2, s.y, i) }
}
/** A window with the night outside. An arched one has a full moon, a half or a crescent, and it's different every time. */
function glass(kit: Kit, x: number, y: number, wide: number, high: number, frame: string, seed: number, arch = false) {
  const z = WALL + 0.04, next = chance(seed + 7)
  kit.box(x, y, z, wide, high, 0.06, OUTSIDE, { glow: true })
  if (arch) kit.put(new CylinderGeometry(wide / 2, wide / 2, 0.06, 20, 1, false, -Math.PI / 2, Math.PI), OUTSIDE, x, y + high / 2, z, { glow: true, turn: [-Math.PI / 2, 0, 0] })
  const moon = arch ? pick(['full', 'half', 'crescent'] as const, Math.random() * 3) : 'full', r = wide * 0.19, mx = x + (next() - 0.5) * wide * 0.4, my = y + high * 0.22
  kit.put(new CircleGeometry(r, 24, 1.2, moon === 'half' ? Math.PI : Math.PI * 2), MOON, mx, my, z + 0.05, { glow: true })
  // The dark part of a crescent is a piece of the sky in front of it.
  if (moon === 'crescent') kit.put(new CircleGeometry(r * 0.88, 24), OUTSIDE, mx + r * 0.42, my + r * 0.16, z + 0.06, { glow: true })
  for (let i = 0; i < 5; i++) kit.put(new CircleGeometry(0.018, 6), '#ffffff', x + (next() - 0.5) * wide * 0.8, y + (next() - 0.6) * high * 0.8, z + 0.05, { glow: true })
  kit.box(x, y - high / 2 - 0.05, z + 0.1, wide + 0.4, 0.13, 0.34, frame, { bevel: 0.03 })
  if (!arch) {
    for (const side of [-1, 1]) kit.box(x + side * (wide / 2 + 0.05), y, z + 0.04, 0.13, high + 0.1, 0.16, frame, { bevel: 0.02 })
    kit.box(x, y + high / 2 + 0.06, z + 0.04, wide + 0.26, 0.13, 0.18, frame, { bevel: 0.02 })
    kit.box(x, y, z + 0.05, 0.05, high, 0.06, frame); kit.box(x, y, z + 0.05, wide, 0.05, 0.06, frame)
  } else {
    for (const side of [-1, 1]) for (let k = 0; k < 4; k++) kit.box(x + side * (wide / 2 + 0.13), y - high / 2 + (k + 0.5) * high / 4, z + 0.08, 0.3, high / 4 - 0.03, 0.36, frame, { bevel: 0.04 })
    for (let k = 0; k < 7; k++) { const a = (k + 0.5) / 7 * Math.PI, r = wide / 2 + 0.13; kit.box(x + Math.cos(a) * r, y + high / 2 + Math.sin(a) * r, z + 0.08, 0.3, Math.PI * r / 7 - 0.02, 0.36, frame, { bevel: 0.04, turn: [0, 0, a] }) }
  }
}
function flame(kit: Kit, x: number, y: number, z: number, size = 1) {
  kit.put(new SphereGeometry(0.11 * size, 10, 8), FLAME, x, y + 0.1 * size, z, { glow: true }, [1, 1.5, 1])
  kit.put(new ConeGeometry(0.085 * size, 0.26 * size, 10), FLAME, x, y + 0.31 * size, z, { glow: true })
  kit.put(new SphereGeometry(0.065 * size, 8, 6), CORE, x, y + 0.06 * size, z + 0.07 * size, { glow: true }, [1, 1.3, 1])
}
function pot(kit: Kit, x: number, y: number, z: number, colour: string, leaves: string) {
  kit.put(new CylinderGeometry(0.3, 0.22, 0.5, 14), colour, x, y + 0.25, z); kit.put(new CylinderGeometry(0.34, 0.34, 0.09, 14), colour, x, y + 0.5, z)
  for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.1 + (i % 3) * 0.1; kit.put(new SphereGeometry(0.2, 8, 6), leaves, x + Math.cos(a) * r, y + 0.72 + (i % 4) * 0.17, z + Math.sin(a) * r, { turn: [Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7] }, [0.5, 1.7, 0.5]) }
}

function home(stairs: readonly Stair[]) {
  const end = stairs.at(-1)!, from = stairs[0]!.x - 4, to = end.x + end.deep + 3
  const kit = new Kit(stairs, { fade: (x, y) => Math.max(smooth(5.4, 8.6, y - kit.line(x)), smooth(1.2, 5, kit.line(x) - y)) })
  steps(kit, stairs, { tread: '#8d6a86', side: '#6d5590', under: 5.6, runner: '#96254f' })
  for (let x = from, i = 0; x < to; x += 0.5, i++) kit.box(x + 0.25, kit.line(x) + 4, WALL - 0.05, 0.5, 10, 0.1, i % 2 ? '#54427f' : '#5e4b8c', { parts: 14 })
  kit.strip(from, to, -0.4, 1.02, WALL + 0.03, 0.08, '#7a659f'); kit.strip(from, to, 1.02, 1.14, WALL + 0.08, 0.16, '#a08bc0'); kit.strip(from, to, -0.3, 0.22, WALL + 0.07, 0.1, '#927db4')
  along(stairs, 6, 2, (x, y) => {
    kit.box(x, y + 1.87, WALL + 0.08, 0.16, 0.34, 0.1, '#c79a4e', { bevel: 0.03 }); kit.box(x, y + 1.81, WALL + 0.2, 0.05, 0.05, 0.3, '#c79a4e')
    kit.put(new CylinderGeometry(0.13, 0.25, 0.32, 16, 1, true), '#ffc070', x, y + 2.07, WALL + 0.34, { glow: true }); kit.put(new CircleGeometry(0.13, 16), '#ffe9b8', x, y + 2.23, WALL + 0.34, { glow: true, turn: [-Math.PI / 2, 0, 0] })
    kit.lamp(x, y + 2.11, WALL + 0.5)
  })
  along(stairs, 12, 5, (x, y, i) => glass(kit, x, y + 2.5, 1.15, 1.6, '#a08bc0', i))
  const art = [['#2f4aa0', '#e8b04a', '#2e7a72'], ['#e06a4a', '#ffd98a', '#7a3f86'], ['#2e7a72', '#f4e3c0', '#c8416a'], ['#7f5bd0', '#ff9ab0', '#30357e']]
  stairs.forEach((s, i) => {
    if (!i || s === end || [0, 1, 5].includes((i - 2) % 6) || (i - 5) % 12 < 2 || (i - 5) % 12 === 11) return
    const [sky, sun, land] = pick(art, i * 3), wide = i % 2 ? 0.8 : 0.62, high = i % 2 ? 0.62 : 0.84, x = s.x + s.deep / 2, y = s.y + 1.85 + (i % 3) * 0.13
    kit.box(x, y, WALL + 0.05, wide + 0.16, high + 0.16, 0.08, '#c79a4e', { bevel: 0.025 }); kit.box(x, y, WALL + 0.08, wide, high, 0.05, sky!)
    kit.put(new CircleGeometry(0.11, 18), sun!, x + wide * 0.2, y + high * 0.16, WALL + 0.112); kit.box(x, y - high * 0.31, WALL + 0.09, wide, high * 0.38, 0.05, land!)
  })
  // The front door.
  const x = end.x + 5.6, y = end.y
  kit.box(x, y + 1.6, WALL + 0.05, 1.9, 3.3, 0.14, '#a08bc0', { bevel: 0.03 }); kit.box(x, y + 1.5, WALL + 0.1, 1.5, 3, 0.14, '#2f8f86', { bevel: 0.03 })
  for (const [dx, dy] of [[-0.34, 0.8], [0.34, 0.8]] as const) kit.box(x + dx, y + dy, WALL + 0.17, 0.5, 0.9, 0.06, '#38a398', { bevel: 0.02 })
  kit.box(x, y + 2.2, WALL + 0.17, 1.1, 0.8, 0.05, '#ffcf7e', { glow: true }); kit.box(x, y + 2.2, WALL + 0.2, 0.05, 0.8, 0.04, '#38a398')
  kit.put(new SphereGeometry(0.07, 12, 8), '#e8b04a', x + 0.58, y + 1.35, WALL + 0.24); kit.lamp(x, y + 2.3, WALL + 0.7, 0.8)
  kit.box(x, y + 0.02, -0.9, 1.7, 0.04, 0.9, '#c98a3e'); pot(kit, x - 1.8, y, -1, '#c8416a', '#3f9a78')
  return kit.build()
}

function garden(stairs: readonly Stair[]) {
  const end = stairs.at(-1)!, from = stairs[0]!.x - 6, to = end.x + end.deep + 5, next = chance(11)
  const kit = new Kit(stairs, { fade: (_, _y, z) => smooth(2, 9, z) })
  steps(kit, stairs, { tread: ['#6f7499', '#787da3', '#696e92', '#74799c'], side: '#53577f', under: 1.6 })
  const blob = new IcosahedronGeometry(0.62, 1), leaf = ['#2c6a5c', '#317564', '#275f55', '#3a8069'] as const, petals = ['#ff6fa5', '#ffd56a', '#f4f0ff', '#b98bff'] as const
  // Grass on both sides, falling away in front.
  kit.strip(from, to, -7, -0.12, -6.4, 9.8, '#2a5a58')
  kit.bank(from, to, -0.3, 1.4, 11, 2.6, '#2d615c')
  for (let x = from; x < to; x += 0.72) {
    const y = kit.line(x)
    kit.put(blob, pick(leaf, next() * 4), x, y + 0.35 + next() * 0.2, -2.35 - next() * 0.3, { turn: [next() * 6, next() * 6, 0] }); kit.put(blob, pick(leaf, next() * 4), x + 0.3, y + 0.95 + next() * 0.25, -2.7 - next() * 0.3, { turn: [next() * 6, next() * 6, 0] })
    for (let k = 0; k < 3; k++) kit.put(new SphereGeometry(0.055 + next() * 0.035, 6, 5), pick(petals, next() * 4), x + next() * 0.7, y + 0.2 + next() * 0.9, -1.78 - next() * 0.1)
    if (next() < 0.5) kit.put(new SphereGeometry(0.06, 6, 5), pick(petals, next() * 4), x + next() * 0.6, y - 0.12, 1.75 + next() * 1.4)
  }
  for (let x = from + 2; x < to; x += 4.6 + next() * 2) {
    const y = kit.line(x), z = -4.4 - next() * 2.6, tall = 1.9 + next() * 1.3
    kit.put(new CylinderGeometry(0.13, 0.22, tall, 8), '#5b4468', x, y + tall / 2, z)
    for (let k = 0; k < 5; k++) kit.put(blob, pick(leaf, next() * 4), x + (next() - 0.5) * 1.5, y + tall + 0.2 + next() * 1.1, z + (next() - 0.5) * 1, { turn: [next() * 6, next() * 6, 0] }, [1.5, 1.35, 1.4])
  }
  along(stairs, 4, 2, (x, y) => {
    kit.put(new CylinderGeometry(0.045, 0.06, 1.75, 8), '#2b2350', x, y + 0.87, WALL - 0.12); kit.box(x, y + 1.98, WALL - 0.12, 0.26, 0.36, 0.26, '#ffc46c', { glow: true })
    kit.put(new ConeGeometry(0.27, 0.22, 4), '#2b2350', x, y + 2.27, WALL - 0.12, { turn: [0, Math.PI / 4, 0] }); kit.box(x, y + 1.78, WALL - 0.12, 0.34, 0.05, 0.34, '#2b2350')
    kit.lamp(x, y + 2, WALL + 0.12, 1.1)
  })
  // A pond with the moon in it, and a bench.
  const x = end.x + 5.3, y = end.y
  kit.put(new CylinderGeometry(1.25, 1.32, 0.24, 28), '#858ab0', x, y + 0.1, -0.2); kit.put(new CircleGeometry(1.08, 28), '#3a55c4', x, y + 0.235, -0.2, { turn: [-Math.PI / 2, 0, 0], glow: true })
  kit.put(new CircleGeometry(0.26, 20), MOON, x + 0.25, y + 0.24, 0.1, { turn: [-Math.PI / 2, 0, 0], glow: true })
  for (const [dx, dz] of [[-0.5, 0.3], [0.62, -0.5], [-0.15, -0.62]] as const) kit.put(new CylinderGeometry(0.17, 0.17, 0.02, 12), '#3f9a78', x + dx, y + 0.25, dz - 0.2)
  kit.box(x - 2.6, y + 0.45, WALL + 0.2, 1.5, 0.09, 0.45, '#a8794f', { bevel: 0.02 }); kit.box(x - 2.6, y + 0.85, WALL, 1.5, 0.34, 0.08, '#a8794f', { bevel: 0.02 })
  for (const side of [-0.6, 0.6]) kit.box(x - 2.6 + side, y + 0.22, WALL + 0.2, 0.09, 0.44, 0.4, '#5b4468')
  return kit.build()
}

function hall(stairs: readonly Stair[]) {
  const end = stairs.at(-1)!, from = stairs[0]!.x - 4, to = end.x + end.deep + 3
  const kit = new Kit(stairs, { fade: (x, y) => Math.max(smooth(5.4, 8.6, y - kit.line(x)), smooth(1, 4.6, kit.line(x) - y)) })
  steps(kit, stairs, { tread: ['#9d95c4', '#958dbd', '#a49cca'], side: '#7a72a8', under: 5.2, lip: '#d8a94e', runner: '#1a5f7c' })
  for (let x = from; x < to; x += 1.2) kit.box(x + 0.6, kit.line(x) + 4, WALL - 0.45, 1.2, 11, 0.1, '#4c4590', { parts: 15 })
  kit.strip(from, to, -0.5, 0.9, WALL - 0.36, 0.08, '#6a62a8'); kit.strip(from, to, 0.9, 1, WALL - 0.33, 0.12, '#d8a94e'); kit.strip(from, to, 3.9, 4, WALL - 0.36, 0.08, '#d8a94e')
  // A balustrade along the back.
  kit.strip(from, to, 0.86, 1.02, WALL + 0.1, 0.24, '#c9c2e6'); kit.strip(from, to, 0, 0.12, WALL + 0.1, 0.2, '#c9c2e6')
  const post = new CylinderGeometry(0.05, 0.075, 0.76, 8)
  for (let x = from; x < to; x += 0.42) kit.put(post, '#aca4cf', x, kit.line(x) + 0.48, WALL + 0.1)
  along(stairs, 4, 1, (x, y, i) => {
    kit.put(new CylinderGeometry(0.3, 0.34, 8, 14, 6), '#a49cca', x, y + 4, WALL - 0.12); kit.box(x, y + 0.2, WALL - 0.12, 0.86, 0.5, 0.7, '#b5add6', { bevel: 0.05 })
    // A globe on a bracket, and a banner between each pair of columns.
    kit.box(x, y + 1.85, WALL + 0.24, 0.07, 0.07, 0.4, '#d8a94e'); kit.put(new SphereGeometry(0.2, 14, 10), '#ffdf9c', x, y + 2.07, WALL + 0.42, { glow: true }); kit.lamp(x, y + 2.07, WALL + 0.62, 1.1, '#ffb060')
    const s = stairs[i + 2]
    if (!s || s === end) return
    const bx = s.x + s.deep / 2, by = s.y + 2.5, colour = pick(['#b02a62', '#1d6f8c', '#8a46b8'], i / 4)
    kit.box(bx, by + 0.98, WALL - 0.3, 1.1, 0.07, 0.1, '#d8a94e'); kit.box(bx, by, WALL - 0.34, 0.94, 1.9, 0.04, colour, { parts: 4 })
    kit.put(new CylinderGeometry(0.47, 0.47, 0.04, 3), colour, bx, by - 1.02, WALL - 0.34, { turn: [Math.PI / 2, 0, 0] }, [1.15, 1, 0.8]); kit.put(new TorusGeometry(0.2, 0.045, 6, 20), '#f0c050', bx, by + 0.2, WALL - 0.3)
  })
  // The big clock at the bottom, one minute to midnight.
  const x = end.x + 5.4, y = end.y
  kit.box(x, y + 1.7, WALL - 0.1, 1.5, 3.4, 0.5, '#6a4a8c', { bevel: 0.05 }); kit.box(x, y + 3.55, WALL - 0.1, 1.8, 0.3, 0.6, '#d8a94e', { bevel: 0.05 })
  kit.put(new CircleGeometry(0.56, 32), '#fff3d6', x, y + 2.6, WALL + 0.17, { glow: true }); kit.put(new TorusGeometry(0.58, 0.06, 8, 32), '#d8a94e', x, y + 2.6, WALL + 0.18)
  kit.box(x, y + 2.76, WALL + 0.19, 0.055, 0.32, 0.02, '#2b1a63', { glow: true }); kit.box(x - 0.02, y + 2.82, WALL + 0.2, 0.035, 0.46, 0.02, '#b02a62', { glow: true, turn: [0, 0, 0.1] })
  kit.box(x, y + 1.05, WALL + 0.17, 0.7, 1.5, 0.04, '#ffbf6a', { glow: true }); kit.put(new CylinderGeometry(0.15, 0.15, 0.05, 20), '#d8a94e', x + 0.12, y + 0.75, WALL + 0.22, { turn: [Math.PI / 2, 0, 0] }); kit.box(x + 0.06, y + 1.25, WALL + 0.21, 0.03, 0.95, 0.02, '#d8a94e', { turn: [0, 0, 0.12] })
  kit.lamp(x, y + 2.4, WALL + 0.9, 0.9, '#ffb060')
  return kit.build()
}

function seaside(stairs: readonly Stair[]) {
  const end = stairs.at(-1)!, from = stairs[0]!.x - 6, to = end.x + end.deep, next = chance(5)
  const kit = new Kit(stairs)
  steps(kit, stairs, { tread: ['#b08058', '#a4754f', '#ba8b62', '#aa7a54'], side: '#7a5668', under: 0, planks: true })
  const rock = new DodecahedronGeometry(1, 0), stone = ['#6d5488', '#775d92', '#644d7e', '#80669a'] as const
  // The cliff behind, and its ledges below.
  for (let x = from - 2; x < to - 5; x += 1.25) {
    const y = kit.line(x)
    kit.put(rock, pick(stone, next() * 4), x, y - 0.9 + next() * 0.5, -3.1 - next() * 0.5, { turn: [next() * 3, next() * 3, next() * 3] }, [1.25, 1.2, 1])
    kit.put(rock, pick(stone, next() * 4), x + 0.4, y - 2.9 + next() * 0.7, -2.6 - next() * 0.8, { turn: [next() * 3, next() * 3, next() * 3] }, [1.6, 1.7, 1.2])
    if (next() < 0.5) kit.put(rock, pick(stone, next() * 4), x, y + 0.5 + next() * 0.6, -4.4 - next(), { turn: [next() * 3, next() * 3, 0] }, [1.5, 1.3, 1.2])
    if (next() < 0.45) kit.put(new IcosahedronGeometry(0.34, 1), '#3a8069', x + next(), y + 0.12 + next() * 0.3, -2.35, {}, [1.3, 0.7, 1])
  }
  // Legs, posts, a rope and a string of lights.
  let last: { x: number; y: number } | undefined
  along(stairs.slice(0, -1), 2, 0, (x, y, i) => {
    for (const z of [-1.25, 1.25]) kit.box(x, y - 2.1, z, 0.13, 4, 0.13, '#5f4460')
    kit.box(x, y + 0.75, -1.42, 0.13, 1.6, 0.13, '#8d6552', { bevel: 0.02 }); kit.put(new SphereGeometry(0.095, 10, 8), '#d9b08a', x, y + 1.6, -1.42)
    const tall = i % 4 === 0
    if (tall) kit.box(x, y + 1.75, -1.42, 0.07, 2.2, 0.07, '#5f4460')
    if (last) for (let k = 0; k < 6; k++) {
      const at = (h: number, sag: number, t: number) => [last!.x + (x - last!.x) * t, last!.y + (y - last!.y) * t + h - sag * 4 * t * (1 - t)] as const
      const [ax, ay] = at(1.35, 0.22, k / 6), [bx, by] = at(1.35, 0.22, (k + 1) / 6)
      kit.box((ax + bx) / 2, (ay + by) / 2, -1.42, Math.hypot(bx - ax, by - ay) + 0.02, 0.055, 0.055, '#d9b08a', { turn: [0, 0, Math.atan2(by - ay, bx - ax)] })
    }
    last = { x, y }
  })
  along(stairs.slice(0, -4), 4, 0, (x, y, i) => {
    const s = stairs[i + 4]!, tx = s.x + s.deep / 2, ty = s.y
    for (let k = 0; k < 9; k++) {
      const t = (k + 0.5) / 9, bx = x + (tx - x) * t, by = y + (ty - y) * t + 2.8 - 0.55 * 4 * t * (1 - t)
      kit.put(new SphereGeometry(0.075, 8, 6), pick(['#ffd27a', '#ff8a7a', '#8fe0c8', '#ffd27a', '#c7a4ff'], k + i), bx, by, -1.42, { glow: true })
      const wide = (tx - x) / 9, down = ((ty - y) - 0.55 * 4 * (1 - 2 * t)) / 9; kit.box(bx, by + 0.09, -1.42, Math.hypot(wide, down) + 0.02, 0.025, 0.025, '#2b2350', { turn: [0, 0, Math.atan2(down, wide)] })
      if (k === 2 || k === 6) kit.lamp(bx, by, -1.2, 0.7, '#ffb870')
    }
  })
  // The beach.
  const x = end.x, y = end.y
  kit.box(x + 6, y - 0.3, -1, 17, 0.5, 12, '#c9a184', { bevel: 0.1 })
  kit.put(new CylinderGeometry(0.05, 0.05, 2.7, 8), '#f4e3c0', x + 6.3, y + 1.3, -1.6, { turn: [0, 0, -0.12] })
  for (let k = 0; k < 8; k++) kit.put(new ConeGeometry(1.5, 0.75, 3, 1, false, k * Math.PI / 4, Math.PI / 4), k % 2 ? '#fff0dc' : '#f0506e', x + 6.46, y + 2.7, -1.6, { turn: [0, 0, -0.12] })
  for (const [dx, dz] of [[-0.42, -0.4], [0.42, -0.4], [-0.42, 0.4], [0.42, 0.4]] as const) { kit.put(new CylinderGeometry(0.17, 0.2, 0.55, 12), '#dcb491', x + 4 + dx, y + 0.2, -1.7 + dz); kit.put(new ConeGeometry(0.21, 0.28, 12), '#dcb491', x + 4 + dx, y + 0.6, -1.7 + dz) }
  kit.box(x + 4, y + 0.15, -1.7, 0.9, 0.36, 0.8, '#d2a985', { bevel: 0.03 }); kit.box(x + 4, y + 0.75, -1.7, 0.03, 0.9, 0.03, '#8d6552'); kit.box(x + 4.15, y + 1.08, -1.7, 0.3, 0.2, 0.02, '#ff6fa5')
  kit.put(new SphereGeometry(0.3, 18, 14), '#ffd56a', x + 5.4, y + 0.24, 0.7); kit.put(new TorusGeometry(0.285, 0.035, 6, 24), '#f0506e', x + 5.4, y + 0.24, 0.7, { turn: [0.4, 0.5, 0] })
  kit.lamp(x + 5, y + 2.2, 0, 0.5, '#ffb870')
  return kit.build()
}

function turret(stairs: readonly Stair[], round: number) {
  const kit = new Kit(stairs, { round }), next = chance(9), end = stairs.at(-1)!
  const wall = ['#5a4b92', '#63539e', '#524489', '#6b5ba8'] as const, tread = ['#7465ac', '#7b6cb4', '#6d5ea4'] as const, side = '#584890'
  steps(kit, stairs, { tread, side, under: 1.15, piece: 1.5 })
  const all = Math.PI * 2 * round, across = 32, wide = all / across, high = 0.56, holes: { x: number; y: number }[] = []
  along(stairs, 8, 5, (x, y, i) => { if (i < stairs.length - 3) { holes.push({ x, y: y + 2.3 }); glass(kit, x, y + 2.15, 0.72, 1.4, '#8d7ec6', i, true) } })
  along(stairs, 4, 3, (x, y) => {
    if (holes.some(h => Math.abs(h.x - x) < 0.9 && Math.abs(h.y - y) < 4)) x += 1.6
    kit.put(new CylinderGeometry(0.12, 0.04, 0.5, 12), '#2c2150', x, y + 1.55, WALL + 0.3); kit.box(x, y + 1.45, WALL + 0.12, 0.08, 0.08, 0.36, '#2c2150')
    flame(kit, x, y + 1.82, WALL + 0.3, 1.15); kit.lamp(x, y + 2, WALL + 0.62, 1.25, '#ff8434')
  })
  // The wall: every stone has a face and four sloping edges, set into dark mortar.
  const mortar = new PlaneGeometry(wide, high), face = stone(wide - 0.045, high - 0.045, 0.045)
  for (let row = Math.floor((end.y - 0.5) / high); row * high < 8; row++) for (let k = 0; k < across; k++) {
    const x = (k + (row % 2 ? 0.5 : 0)) * wide, y = (row + 0.5) * high
    kit.put(mortar, '#2e2260', x, y, WALL - 0.05)
    if (holes.some(h => { const dx = h.x - x; return Math.abs(dx - Math.round(dx / all) * all) < 0.62 && Math.abs(y - h.y) < 1.15 })) continue
    kit.add(face, pick(wall, next() * 4), new Matrix4().makeTranslation(x, y, WALL + (next() - 0.5) * 0.06))
  }
  // A round floor of flagstones, with a rug.
  for (let ring = 0; ring < 4; ring++) for (let k = 0; k < across; k++) {
    const deep = (round - 1.4) / 4
    kit.put(new PlaneGeometry(wide, deep), pick(tread, k + ring * 2 + Math.floor(next() * 2)), k * wide, end.y - 0.04, 1.4 + (ring + 0.5) * deep, { turn: [-Math.PI / 2, 0, 0] })
    if (!ring) kit.put(new PlaneGeometry(wide, 3), side, k * wide, end.y - 0.06, -0.05, { turn: [-Math.PI / 2, 0, 0] })
  }
  kit.put(new CylinderGeometry(0.62, 0.62, 0.03, 24), '#b02a62', end.x + 5, end.y + 0.015, 0); kit.put(new TorusGeometry(0.62, 0.03, 6, 24), '#d8a94e', end.x + 5, end.y + 0.02, 0, { turn: [Math.PI / 2, 0, 0] })
  return kit.build()
}
/** A stone with sloping edges. Its back is never seen, so it hasn't got one. */
function stone(wide: number, high: number, edge: number) {
  const ring = (w: number, h: number, z: number) => [[-w, -h, z], [w, -h, z], [w, h, z], [-w, h, z]] as const, back = ring(wide / 2, high / 2, 0), front = ring(wide / 2 - edge, high / 2 - edge, edge), at: number[] = []
  const four = (a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[]) => at.push(...a, ...b, ...c, ...a, ...c, ...d)
  four(...front)
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; four(back[i]!, back[j]!, front[j]!, front[i]!) }
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(at), 3))
  geometry.computeVertexNormals()
  return geometry
}

export function room(id: StaircaseId): Group {
  const { stairs } = STAIRCASES[id]
  return id === 'home' ? home(stairs) : id === 'garden' ? garden(stairs) : id === 'hall' ? hall(stairs) : id === 'seaside' ? seaside(stairs) : turret(stairs, STAIRCASES.turret.round)
}
