import assert from 'node:assert/strict'
import { after, describe, test } from 'node:test'
import { modules } from './harness.mjs'

const { server, result: [{ coil, points, STRIDE }, { SPRINGS }, { STAIRCASES }] } = await modules(['sim/Coils', 'sim/Springs', 'sim/Stairs'])
after(() => server.close())

/** Every different step that a spring can take on the real stairs, with the stairs under it. It can rest on any of them, so any step can be a short one. */
function steps(reach) {
  const found = new Map()
  for (const { stairs } of Object.values(STAIRCASES)) for (let i = 1; i < stairs.length - 1; i++) for (let from = Math.max(0, i - reach); from < i; from++) for (let to = i + 1; to <= Math.min(i + reach, stairs.length - 1); to++) {
    const x = stairs[i].stand, y = stairs[i].y
    const step = { run: stairs[to].stand - x, drop: y - stairs[to].y, back: x - stairs[from].stand, last: stairs[from].y - y }
    found.set(Object.values(step).map(v => v.toFixed(2)).join(), { step, floor: at => { for (let k = from; k < to; k++) if (at + x < stairs[k].x + stairs[k].deep) return stairs[k].y - y; return stairs[to].y - y } })
  }
  return [...found.values()]
}
const POSE = { settle: 0, lean: 0, shake: 0 }
const draw = (spring, step, t, swapped = false, pose = POSE) => { const out = new Float32Array(points(spring) * STRIDE); coil(spring, step, { ...pose, t }, swapped, out); return out }
const each = (out, visit) => { for (let i = 0; i < out.length; i += STRIDE) visit(out[i], out[i + 1], out[i + 2], i) }
const length = out => { let sum = 0; for (let i = STRIDE; i < out.length; i += STRIDE) sum += Math.hypot(out[i] - out[i - STRIDE], out[i + 1] - out[i + 1 - STRIDE], out[i + 2] - out[i + 2 - STRIDE]); return sum }
const TIMES = Array.from({ length: 51 }, (_, i) => i / 50)

for (const [name, spring] of Object.entries(SPRINGS)) describe(name, () => {
  const all = steps(spring.reach), hops = spring.reach > 1 ? [] : steps(2)
  test('nothing jumps when the two ends swap over', () => {
    for (const { step } of all) {
      const before = draw(spring, step, 1), now = draw(spring, { ...step, back: step.run, last: step.drop }, 0, true)
      each(before, (x, y, z, i) => { const far = Math.hypot(x - step.run - now[i], y + step.drop - now[i + 1], z - now[i + 2]); if (!(far < 0.03)) assert.fail(`a point moved ${far.toFixed(3)}`) })
    }
  })
  test('the wire never goes through a stair, even when it skips one', () => {
    for (const { step, floor } of [...all, ...hops]) for (const t of TIMES) each(draw(spring, step, t), (x, y) => { if (y < floor(x) + spring.wire - 0.035) assert.fail(`${(floor(x) - y).toFixed(3)} under at ${t}, x ${x.toFixed(2)}, step ${JSON.stringify(step)}`) })
  })
  test('the wire stays the same length', () => {
    const natural = length(draw(spring, all[0].step, 0))
    for (const { step } of all) for (const t of TIMES) { const part = length(draw(spring, step, t)) / natural; assert.ok(Math.abs(part - 1) < 0.05, `${part.toFixed(3)} at ${t}`) }
  })
  test('nothing moves too far between two frames', () => {
    let last = draw(spring, all[0].step, 0)
    for (let i = 1; i <= 200; i++) { const now = draw(spring, all[0].step, i / 200); each(now, (x, y, z, k) => { const far = Math.hypot(x - last[k], y - last[k + 1], z - last[k + 2]); if (!(far < 0.16 * spring.reach)) assert.fail(`a point moved ${far.toFixed(3)} at ${i / 200}`) }); last = now }
  })
  test('it stands in a stack on its stair when it stops', () => {
    const out = draw(spring, all[0].step, 0.27, false, { settle: 1, lean: 0, shake: 0 })
    let top = 0
    each(out, (x, y) => { top = Math.max(top, y); assert.ok(y > 0 && Math.abs(x) < spring.radius * 1.3) })
    assert.ok(Math.abs(top - spring.turns * spring.wire * 2) < 0.1, `it was ${top.toFixed(2)} tall`)
  })
})
