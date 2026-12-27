import assert from 'node:assert/strict'
import { after, describe, test } from 'node:test'
import { modules } from './harness.mjs'

const { server, result: [{ Walk, GENTLE, FIRM }, { SPRINGS }, { STAIRCASES }, { LAND }] } = await modules(['sim/Walk', 'sim/Springs', 'sim/Stairs', 'sim/Coils'])
after(() => server.close())
const DT = 1 / 60
/** Two hundred ordinary stairs, with nowhere to rest. */
const long = Array.from({ length: 401 }, (_, i) => ({ x: i * 1.45, deep: 1.45, y: -i * 0.62, drop: i ? 0.62 : 0, rest: !i || i === 400, stand: i * 1.45 + 0.72 }))
const settle = (walk, each) => { for (let i = 0; i < 60 * 600; i++) { walk.step(DT); each?.(walk); if (walk.doing === 'resting') return } throw new Error('it never stopped') }

// Steps from a gentle push and a firm one (PLAN.md, §4).
const TABLE = { steel: [14, 20], rainbow: [7, 10], brass: [23, 34], pocket: [5, 8], long: [9, 13], wonky: [8, 12] }
for (const [name, [gentle, firm]] of Object.entries(TABLE)) test(`${name} goes about ${gentle} steps from a gentle push and ${firm} from a firm one`, () => {
  for (const [power, want] of [[GENTLE, gentle], [FIRM, firm]]) {
    const walk = new Walk(SPRINGS[name], long, 'marble'), again = new Walk(SPRINGS[name], long, 'marble')
    for (const w of [walk, again]) { w.push(power); settle(w) }
    assert.ok(Math.abs(walk.steps - want) <= 1, `${walk.steps} steps`)
    assert.equal(walk.at, again.at)
  }
})

describe('nudging', () => {
  const at = part => { const walk = new Walk(SPRINGS.steel, long, 'marble'); walk.push(GENTLE); while (walk.doing !== 'walking' || walk.t < part) walk.step(DT); return walk }
  test('as it lands, it gives energy, but only once a step', () => {
    const walk = at(LAND), before = walk.energy
    assert.ok(walk.nudge()); assert.ok(walk.energy > before)
    const after = walk.energy
    assert.ok(!walk.nudge()); assert.equal(walk.energy, after)
  })
  test('at any other moment it takes nothing away', () => {
    for (const part of [0.02, 0.3, 0.9]) { const walk = at(part), before = walk.energy; assert.ok(!walk.nudge()); assert.equal(walk.energy, before) }
  })
  test('one every fourth step keeps steel going', () => {
    const walk = new Walk(SPRINGS.steel, long, 'marble'); walk.push(FIRM)
    let on = 0
    for (let i = 0; i < 60 * 100; i++) { walk.step(DT); if (walk.steps % 4 === 0 && walk.steps !== on && walk.t > LAND) { on = walk.steps; walk.nudge() } }
    assert.ok(walk.steps > 60, `it stopped after ${walk.steps}`)
  })
})

test('too hard a push skips a stair, and loses most of its energy', () => {
  const walk = new Walk(SPRINGS.steel, long, 'marble'); walk.push(1.3)
  assert.equal(walk.to, 2); settle(walk)
  assert.ok(walk.at < 14, `it got to ${walk.at}`)
})

for (const [name, { stairs, surface }] of Object.entries(STAIRCASES)) describe(name, () => {
  test('has a rest every 12 to 20 stairs, and a sensible shape', () => {
    let last = 0
    stairs.forEach((s, i) => {
      if (i && i < stairs.length - 1) assert.ok(s.deep < 2, `${i} is a double stair`)
      if (i) assert.ok(Math.abs(s.x - stairs[i - 1].x - stairs[i - 1].deep) < 1e-9 && s.y < stairs[i - 1].y)
      if (i && s.rest) { assert.ok(i - last >= 12 && i - last <= 20, `${i - last} stairs`); last = i }
    })
  })
  test('every spring gets to the bottom with gentle pushes, stopping at every rest', () => {
    for (const [id, spring] of Object.entries(SPRINGS)) {
      const walk = new Walk(spring, stairs, surface), stops = new Set()
      for (let pushes = 0; !walk.finished; pushes++) {
        assert.ok(pushes < stairs.length, `${id} is stuck on ${walk.at}`)
        assert.ok(walk.push(GENTLE))
        settle(walk, w => assert.ok(Math.abs(w.x - w.stair.stand) < 1e-9))
        stops.add(walk.at)
      }
      stairs.forEach((s, i) => { if (i && s.rest) assert.ok(stops.has(i), `${id} went past the rest on ${i}`) })
      assert.ok(!walk.push(1))
    }
  })
  test('the camera has a smooth path to follow while it walks', () => {
    const walk = new Walk(SPRINGS.steel, stairs, surface); walk.push(FIRM)
    let last = walk.middle.x
    settle(walk, w => { if (Math.abs(w.middle.x - last) > 0.1) assert.fail(`it jumped ${(w.middle.x - last).toFixed(2)} while ${w.doing}`); last = w.middle.x })
  })
})
