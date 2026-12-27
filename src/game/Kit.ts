import { AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, Euler, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Points, PointsMaterial, Quaternion, Vector3 } from 'three'
import type { Material } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { Stair } from '../sim/Stairs.ts'

/** The page, the launch images and everything far away. */
export const NIGHT = '#2b1a63'
const CHUNK = 12

export interface Look { bevel?: number; /** Radians round x, y and z. */ turn?: readonly [number, number, number]; /** Lit from inside. */ glow?: boolean; /** Faces up and down it, for lamplight to fall on. */ parts?: number }
interface Lamp { x: number; y: number; z: number; power: number; colour: Color }
/** Only what's near the front casts a shadow. */
type Kind = 'front' | 'back' | 'glow'
const BACK = -1.3
interface Pile { kind: Kind; position: number[]; normal: number[]; colour: number[]; index: number[] }

/** Takes a point beside straight stairs to where it is beside stairs that go round. The wall is on the outside, and you're in the middle. */
export function bend(round: number, p: Vector3, n?: Vector3) {
  const a = p.x / round, sin = Math.sin(a), cos = Math.cos(a), r = round - p.z
  p.set(r * sin, p.y, -r * cos)
  if (n) n.set(n.x * cos - n.z * sin, n.y, n.x * sin + n.z * cos)
}
/** The slope of the stairs, as a height at any x. The top and the bottom are flat. */
export function slopeOf(stairs: readonly Stair[]) {
  const at = stairs.flatMap((s, i) => !i || i === stairs.length - 1 ? [[s.x + 0.7, s.y], [s.x + s.deep - 0.7, s.y]] : [[s.x + s.deep / 2, s.y]]) as [number, number][]
  return (x: number) => {
    let i = 1
    while (i < at.length - 1 && at[i]![0] < x) i++
    const [ax, ay] = at[i - 1]!, [bx, by] = at[i]!, k = Math.min(1, Math.max(0, (x - ax) / (bx - ax)))
    return ay + (by - ay) * k
  }
}

/** Builds a staircase and the place it's in. Everything is one of two materials, merged into pieces that are only drawn when they're in view, with the lamplight painted on. */
export class Kit {
  readonly line: (x: number) => number
  private round?: number
  private fade?: (x: number, y: number, z: number) => number
  private piles = new Map<string, Pile>()
  private lamps: Lamp[] = []

  /** `fade` says how much of a point is lost in the night, from 0 to 1. */
  constructor(stairs: readonly Stair[], options: { round?: number; fade?: (x: number, y: number, z: number) => number } = {}) {
    this.line = slopeOf(stairs); this.round = options.round; this.fade = options.fade
  }

  add(geometry: BufferGeometry, colour: string, at: Matrix4, kind: Kind = at.elements[14]! < BACK ? 'back' : 'front') {
    const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal'), c = new Color(colour), v = new Vector3(), turn = new Matrix4().copy(at).invert().transpose(), { x, y } = v.setFromMatrixPosition(at)
    const key = `${kind} ${Math.floor(this.round ? y / 6 : x / CHUNK)}`, pile = this.piles.get(key) ?? { kind, position: [], normal: [], colour: [], index: [] }, first = pile.position.length / 3
    this.piles.set(key, pile)
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(at); pile.position.push(v.x, v.y, v.z)
      v.fromBufferAttribute(n, i).transformDirection(turn); pile.normal.push(v.x, v.y, v.z)
      pile.colour.push(c.r, c.g, c.b)
    }
    if (geometry.index) for (const i of geometry.index.array) pile.index.push(first + i)
    else for (let i = 0; i < p.count; i++) pile.index.push(first + i)
  }
  /** Any shape, by its middle. */
  put(geometry: BufferGeometry, colour: string, x: number, y: number, z: number, { turn = [0, 0, 0], glow = false }: Look = {}, scale: readonly [number, number, number] = [1, 1, 1]) {
    this.add(geometry, colour, new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(...scale)), glow ? 'glow' : undefined)
  }
  box(x: number, y: number, z: number, wide: number, high: number, deep: number, colour: string, look: Look = {}) {
    this.put(look.bevel ? new RoundedBoxGeometry(wide, high, deep, 1, look.bevel) : new BoxGeometry(wide, high, deep, 1, look.parts ?? 1, 1), colour, x, y, z, look)
  }
  /** A strip that follows the slope, from `lo` to `hi` above it: a rail, a skirting board or a bank of grass. */
  strip(from: number, to: number, lo: number, hi: number, z: number, deep: number, colour: string, each = 1.45) {
    const n = Math.max(1, Math.round((to - from) / each)), wide = (to - from) / n
    for (let i = 0; i < n; i++) {
      const x = from + (i + 0.5) * wide, a = this.line(x - wide / 2), b = this.line(x + wide / 2)
      this.add(new BoxGeometry(wide, hi - lo, deep), colour, new Matrix4().set(1, 0, 0, x, (b - a) / wide, 1, 0, (a + b) / 2 + (lo + hi) / 2, 0, 0, 1, z, 0, 0, 0, 1))
    }
  }
  /** Ground that follows the slope one way, and falls away the other: from `near` behind to `far` in front, going down by `down`. */
  bank(from: number, to: number, y: number, near: number, far: number, down: number, colour: string, each = 1.45) {
    const n = Math.round((to - from) / each), wide = (to - from) / n
    for (let i = 0; i < n; i++) {
      const x = from + (i + 0.5) * wide, a = this.line(x - wide / 2), b = this.line(x + wide / 2)
      this.add(new PlaneGeometry(wide, 1, 1, 6), colour, new Matrix4().set(1, 0, 0, x, (b - a) / wide, down, 1, (a + b) / 2 + y - down / 2, 0, near - far, 0, (near + far) / 2, 0, 0, 0, 1), 'back')
    }
  }
  /** A light. Its glow is yellower than what it lights, or it would look pink against the violet. */
  lamp(x: number, y: number, z: number, power = 1, colour = '#ffa452') { this.lamps.push({ x, y, z, power, colour: new Color(colour) }) }

  build() {
    const group = new Group(), v = new Vector3(), n = new Vector3(), { round, lamps } = this, all = round ? Math.PI * 2 * round : 0
    const solid = night(new MeshStandardMaterial({ vertexColors: true, color: '#d6d2de', roughness: 0.78, envMapIntensity: 0.12 })), glow = night(new MeshBasicMaterial({ vertexColors: true, toneMapped: false }))
    for (const { kind, position, normal, colour, index } of this.piles.values()) {
      const lit = kind === 'glow', fade: number[] = []
      for (let i = 0; i < position.length; i += 3) {
        v.fromArray(position, i); n.fromArray(normal, i)
        fade.push(this.fade?.(v.x, v.y, v.z) ?? 0)
        if (!lit) {
          let r = 0, g = 0, b = 0
          for (const l of lamps) {
            let x = l.x - v.x
            if (round) x -= Math.round(x / all) * all
            const y = l.y - v.y, z = l.z - v.z, d = x * x + y * y + z * z
            if (d > 30) continue
            const k = l.power * Math.max(0, 0.35 + 0.65 * (x * n.x + y * n.y + z * n.z) / Math.sqrt(d + 0.01)) / (0.35 + d) * (1 - d / 30) * 2.4
            r += k * l.colour.r; g += k * l.colour.g; b += k * l.colour.b
          }
          colour[i]! *= 1 + r; colour[i + 1]! *= 1 + g; colour[i + 2]! *= 1 + b
          // A little of the lamp's own colour, however dark the thing it falls on.
          colour[i]! += r * 0.05; colour[i + 1]! += g * 0.05; colour[i + 2]! += b * 0.05
        }
        if (round) { bend(round, v, n); v.toArray(position, i); n.toArray(normal, i) }
      }
      const geometry = new BufferGeometry()
      for (const [name, data, size] of [['position', position, 3], ['normal', normal, 3], ['color', colour, 3], ['fade', fade, 1]] as const) geometry.setAttribute(name, new BufferAttribute(new Float32Array(data), size))
      geometry.setIndex(index)
      const mesh = new Mesh<BufferGeometry, Material>(geometry, lit ? glow : solid)
      mesh.castShadow = kind === 'front'; mesh.receiveShadow = !lit
      group.add(mesh)
    }
    if (lamps.length) {
      const at = new BufferGeometry().setFromPoints(lamps.map(l => { const p = new Vector3(l.x, l.y, l.z + 0.12); if (round) bend(round, p); return p }))
      at.setAttribute('color', new BufferAttribute(new Float32Array(lamps.flatMap(l => l.colour.clone().lerp(new Color('#ffd23c'), 0.6).multiplyScalar(0.55 * Math.min(1.2, l.power)).toArray())), 3))
      group.add(new Points(at, new PointsMaterial({ size: 1, map: halo(), vertexColors: true, blending: AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, fog: false })))
    }
    this.piles.clear()
    return group
  }
}

/** Lets a material fade into the night at the edges of the staircase, after the light and the fog. */
function night<T extends Material>(material: T) {
  material.onBeforeCompile = shader => {
    shader.uniforms.night = { value: new Color(NIGHT).convertLinearToSRGB() }
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'attribute float fade; varying float vFade;\nvoid main() { vFade = fade;')
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform vec3 night; varying float vFade;\nvoid main() {').replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, night, vFade);')
  }
  // MeshBasicMaterial and MeshStandardMaterial both end with that chunk.
  return material
}

let soft: CanvasTexture | undefined
/** The glow round a lamp. */
function halo() {
  if (soft) return soft
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d')!
  canvas.width = canvas.height = 64
  const fill = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  for (const [at, light] of [[0, 1], [0.15, 0.6], [0.4, 0.18], [0.7, 0.04], [1, 0]] as const) fill.addColorStop(at, `rgb(255 255 255 / ${light})`)
  g.fillStyle = fill; g.fillRect(0, 0, 64, 64)
  return soft = new CanvasTexture(canvas)
}
