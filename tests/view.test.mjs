import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { modules } from './harness.mjs'

const { server, result: [{ SpringView }, { SPRING_IDS }] } = await modules(['game/SpringView', 'sim/Springs'])
after(() => server.close())

test('the wire is never inside out, whichever end is planted', () => {
  for (const id of SPRING_IDS) for (const swapped of [false, true]) for (const round of [undefined, 4.4]) {
    const view = new SpringView(id, 'red'), { index, attributes: { position: p, normal: n } } = view.mesh.geometry
    view.pose({ run: 1.45, drop: 0.62, back: 1.45, last: 0.62 }, { t: 0.6, settle: 0, lean: 0, shake: 0 }, swapped, 3, 0, round)
    let wrong = 0
    // Leave out both ends, which close to a point.
    for (let i = 600; i < index.count - 600; i += 3) {
      const [a, b, c] = [0, 1, 2].map(k => index.getX(i + k)), at = (from, to) => ['getX', 'getY', 'getZ'].map(g => p[g](to) - p[g](from)), u = at(a, b), v = at(a, c)
      if ((u[1] * v[2] - u[2] * v[1]) * n.getX(a) + (u[2] * v[0] - u[0] * v[2]) * n.getY(a) + (u[0] * v[1] - u[1] * v[0]) * n.getZ(a) <= 0) wrong++
    }
    assert.equal(wrong, 0, `${id}, ${swapped ? 'swapped' : 'not swapped'}, ${round ? 'round' : 'straight'}`)
  }
})
