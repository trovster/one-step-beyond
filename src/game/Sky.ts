import { BufferAttribute, BufferGeometry, CircleGeometry, Color, Group, Mesh, MeshBasicMaterial, OrthographicCamera, PlaneGeometry, Points, PointsMaterial, Scene } from 'three'
import type { WebGLRenderer } from 'three'
import type { StaircaseId } from '../sim/Stairs.ts'

/** Colours from the top of the picture to the bottom, with how high each one is: 1 is the top, and -1 is the bottom. */
type Bands = readonly (readonly [height: number, colour: string])[]
const SKIES: Partial<Record<StaircaseId, Bands>> = {
  garden: [[1, '#1c1150'], [0.5, '#35247c'], [0.05, '#6a4aa6'], [-0.3, '#8a5cae'], [-1, '#2a2a66']],
  // The sea starts at the horizon.
  seaside: [[1, '#1c1150'], [0.65, '#3a2787'], [0.36, '#8a5cae'], [0.25, '#c47aa8'], [0.249, '#3a5cc0'], [-0.3, '#2a3f9c'], [-1, '#1f1c62']],
}

/** What's behind the stairs outdoors: a flat picture, drawn before everything else. */
export class Sky {
  private scene = new Scene()
  private camera = new OrthographicCamera(-1, 1, 1, -1, -1, 1)
  private moon = new Group()
  private hills: Mesh[] = []
  private back?: Mesh

  get on() { return !!this.back }
  show(id: StaircaseId) {
    this.scene.traverse(o => { if (o instanceof Mesh || o instanceof Points) { o.geometry.dispose(); o.material.dispose() } })
    this.scene.clear(); this.moon.clear(); this.hills = []; this.back = undefined
    const bands = SKIES[id]
    if (!bands) return
    let order = 0
    const put = (geometry: BufferGeometry, colour: string, opacity = 1, to: Group | Scene = this.scene) => {
      const mesh = new Mesh(geometry, new MeshBasicMaterial({ color: colour, toneMapped: false, depthTest: false, transparent: true, opacity }))
      mesh.renderOrder = order++; mesh.frustumCulled = false; to.add(mesh)
      return mesh
    }
    const strip = (at: number[], colours?: number[]) => {
      const index: number[] = [], geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(at), 3))
      for (let i = 2; i < at.length / 3; i += 2) index.push(i - 2, i - 1, i, i, i - 1, i + 1, i - 2, i, i - 1, i, i + 1, i - 1) // Both sides.
      if (colours) geometry.setAttribute('color', new BufferAttribute(new Float32Array(colours), 3))
      return geometry.setIndex(index)
    }
    this.back = put(strip(bands.flatMap(([y]) => [-1, y, 0, 1, y, 0]), bands.flatMap(([, ink]) => { const c = new Color(ink).toArray(); return [...c, ...c] })), '#ffffff')
    Object.assign(this.back.material, { vertexColors: true })
    const stars = new Points(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(Array.from({ length: 70 }, (_, i) => [Math.sin(i * 127.1) * 2.4, 0.3 + Math.abs(Math.sin(i * 311.7)) * 0.7, 0]).flat()), 3)), new PointsMaterial({ size: 2.6 * Math.min(devicePixelRatio, 2), sizeAttenuation: false, transparent: true, opacity: 0.75, depthTest: false }))
    stars.renderOrder = order++; stars.frustumCulled = false; this.scene.add(stars)
    for (const [size, opacity] of [[0.24, 0.05], [0.165, 0.08], [0.09, 1]] as const) put(new CircleGeometry(size, 40), '#fff0c4', opacity, this.moon)
    // The moon on the water, or hills.
    if (id === 'seaside') for (let i = 0; i < 9; i++) put(new PlaneGeometry(0.17 - i * 0.008 + (i % 3) * 0.05, 0.009), '#fff0c4', 0.5 - i * 0.045, this.moon).position.set(((i * 7) % 5 - 2) * 0.012, -0.42 - i * 0.045, 0)
    else for (const [ink, high, k] of [['#4a3b8c', 0.02, 1], ['#33357a', -0.22, 1.7]] as const) this.hills.push(put(strip(Array.from({ length: 71 }, (_, i) => { const x = -3 + i * 0.09; return [x, high + Math.sin(x * 2.3 * k + k) * 0.09 + Math.sin(x * 5.1 + k * 3) * 0.035, 0, x, -1, 0] }).flat()), ink))
    this.scene.add(this.moon)
  }
  /** `along` is how far down the stairs you are, from 0 to 1. The hills go by slowly. */
  draw(renderer: WebGLRenderer, aspect: number, along: number) {
    if (!this.back) return
    this.camera.left = -aspect; this.camera.right = aspect; this.camera.updateProjectionMatrix()
    this.back.scale.x = aspect; this.moon.position.set(aspect * 0.5, 0.64, 0)
    this.hills.forEach((hill, i) => { hill.position.x = (0.5 - along) * 0.5 * (i + 1) })
    renderer.render(this.scene, this.camera)
  }
}
