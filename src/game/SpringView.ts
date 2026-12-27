import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { coil, points, STRIDE } from '../sim/Coils.ts'
import type { Pose, Step } from '../sim/Coils.ts'
import { SPRINGS } from '../sim/Springs.ts'
import type { SpringId } from '../sim/Springs.ts'
import { dye } from './Colours.ts'
import type { ColourId } from './Colours.ts'
import { bend } from './Kit.ts'

/** Sides to the wire. */
const SIDES = 8
const v = new Vector3(), n = new Vector3()

/** One long tube, bent into shape on the processor each frame: a few thousand points, and the shadow follows for nothing. */
export class SpringView {
  readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>
  readonly id: SpringId
  private wire: Float32Array
  private position: BufferAttribute
  private normal: BufferAttribute
  private colour: BufferAttribute

  constructor(id: SpringId, colour: ColourId) {
    this.id = id
    const spring = SPRINGS[id], count = points(spring), geometry = new BufferGeometry(), index: number[] = [], numbers = () => new BufferAttribute(new Float32Array(count * SIDES * 3), 3)
    this.wire = new Float32Array(count * STRIDE)
    this.position = numbers().setUsage(DynamicDrawUsage); this.normal = numbers().setUsage(DynamicDrawUsage); this.colour = numbers()
    for (let i = 0; i < count - 1; i++) for (let j = 0; j < SIDES; j++) {
      const a = i * SIDES + j, b = i * SIDES + (j + 1) % SIDES
      index.push(a, a + SIDES, b, b, a + SIDES, b + SIDES)
    }
    geometry.setAttribute('position', this.position).setAttribute('normal', this.normal).setAttribute('color', this.colour).setIndex(index)
    const material = new MeshStandardMaterial({ vertexColors: true, emissive: '#ffffff', ...(spring.metal ? { metalness: 0.85, roughness: 0.26 } : { metalness: 0, roughness: 0.28 }) })
    // It glows in its own colour, so that it's never lost in the dark.
    material.onBeforeCompile = shader => { shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb;') }
    this.mesh = new Mesh(geometry, material)
    this.mesh.castShadow = this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false // Its size changes every frame.
    this.paint(colour); this.glow = 0
  }

  /** 0 is as usual, and 1 is just after a nudge in time. */
  set glow(value: number) { this.mesh.material.emissiveIntensity = (SPRINGS[this.id].metal ? 0.14 : 0.24) + value * 0.75 }
  paint(colour: ColourId) {
    const at = dye(this.id, colour), last = points(SPRINGS[this.id]) - 1
    for (let i = 0; i <= last; i++) { const c = at(i / last); for (let j = 0; j < SIDES; j++) this.colour.setXYZ(i * SIDES + j, c.r, c.g, c.b) }
    this.colour.needsUpdate = true
  }
  /** Puts the planted end at (x, y), beside straight stairs or ones that go round. */
  pose(step: Step, pose: Pose, swapped: boolean, x: number, y: number, round?: number) {
    const { wire: w, position, normal } = this, spring = SPRINGS[this.id], last = points(spring) - 1, side = swapped ? 1 : -1 // The wire is a mirror image when the ends have swapped. Without this the tube would be inside out.
    coil(spring, step, pose, swapped, w)
    for (let i = 0, k = 0; i <= last; i++) {
      const o = i * STRIDE, thick = i && i < last ? spring.wire : 0 // Closed at both ends.
      for (let j = 0; j < SIDES; j++, k++) {
        const a = j / SIDES * Math.PI * 2, out = Math.cos(a), along = side * Math.sin(a)
        n.set(out * w[o + 3]! + along * w[o + 6]!, out * w[o + 4]! + along * w[o + 7]!, out * w[o + 5]!)
        v.set(w[o]!, w[o + 1]!, w[o + 2]!).addScaledVector(n, thick)
        v.x += x; v.y += y
        if (round) bend(round, v, n)
        position.setXYZ(k, v.x, v.y, v.z); normal.setXYZ(k, n.x, n.y, n.z)
      }
    }
    position.needsUpdate = normal.needsUpdate = true
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose() }
}
