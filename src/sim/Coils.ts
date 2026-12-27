// Where every coil of a walking spring is, at any moment of a step. No three.js, so that it runs in the tests.
//
// A spring walks the way feet do. One end stays planted on a stair while the other lifts off the stair before, passes over the top
// and lands on the stair after. Then the coils pour across, the planted end is left with none, and the two ends swap over.
//
// The middle line of the spring is a stack going straight up from the planted end, an arch, and a leg going down to the other end.
// x is along the stairs, y is up, and (0, 0) is where the planted end sits.

export interface Coil { /** From the middle of a coil to the middle of the wire. */ radius: number; /** Half the thickness of the wire. */ wire: number; turns: number; /** How far along it one coil is bent, from 0 to 1. */ kink?: number }
/** A step: how far along and down it goes, and how far back and up the free end came from. */
export interface Step { run: number; drop: number; back: number; last: number }
export interface Pose {
  /** From 0 (the free end lifts off) to 1 (the planted end is about to). */
  t: number
  /** How far it has sunk into a stack: 1 is all the way. Only while the free end is over the top. */
  settle: number
  /** How far the top is leaning, in radians. */
  lean: number
  /** Shaking, from 0 to 1. */
  shake: number
}

/** Points round each coil. */
export const ROUND = 32
/** Numbers for each point: where it is (x, y, z), which way is out of the coil (x, y, z), and which way the spring goes (x, y). */
export const STRIDE = 8
export const points = (s: Coil) => s.turns * ROUND + 1

/** When the free end is over the top, and when it lands. */
export const TOP = 0.27, LAND = 0.54
/** The share of the coils that are on the planted end as the other lifts off. */
const HELD = 0.52
/** The gap left under the arch, so that a coil never cuts a corner. */
const CLEAR = 0.07
/** Places along the middle line where the spacing is worked out. */
const PARTS = 160

const clamp = (v: number) => Math.min(1, Math.max(0, v))
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** The shape of the middle line. */
export function shape({ wire, turns }: Coil, { run, drop, back, last }: Step, { t, settle, lean }: Pose) {
  const all = turns * wire * 2, held = HELD * all, up = smooth(0, TOP, t), over = smooth(TOP, LAND, t), pour = clamp((t - LAND) / (1 - LAND))
  // How high the arch starts. It ends where the next step begins, seen from one stair further down.
  const begin = Math.max(held, last) + CLEAR, end = Math.max(held, drop) + CLEAR - drop
  const high = t < TOP ? lerp(begin, 0.66 * all, up) : t < LAND ? lerp(0.66 * all, 0.62 * all, over) : lerp(0.62 * all, end, smooth(0, 1, pour))
  // How many coils are resting on each end, as a height.
  const sent = pour * (1.25 - 0.25 * pour)
  const near = t < TOP ? lerp(held, 0.56 * all, up) : t < LAND ? lerp(0.56 * all, 0.5 * all, over) : lerp(0.5 * all, 0, sent), far = held * sent
  // How far round the free end has turned: half a turn back, to half a turn on.
  const bend = t < LAND ? Math.PI * (2 * lerp(t / LAND, smooth(0, LAND, t), 0.4) - 1) : Math.PI
  const arch = Math.hypot((bend < 0 ? back : run) / 2 * bend, 0.8 * all * Math.sqrt(Math.max(0, 1 - (bend / Math.PI) ** 2)))
  const fall = clamp((t - TOP) / (LAND - TOP))
  const leg = t < TOP ? (begin - last) * (1 - clamp(t / TOP / 0.4)) ** 2 : (high + drop) * fall * fall
  if (!settle && !lean) return { high, near, far, bend, arch, leg }
  // Standing still: a stack, with the top half able to lean.
  return { high: lerp(high, all / 2, settle), near: lerp(near, all, settle), far: far * (1 - settle), bend: bend * (1 - settle) + lean, arch: lerp(arch, all / 2, settle), leg: leg * (1 - settle) }
}

const line = new Float32Array((PARTS + 1) * 4) // x, y, lean and coils so far

/** Fills `out` with every point of the wire. `swapped`: the end that's planted is the one that the wire finishes at. */
export function coil(spring: Coil, step: Step, pose: Pose, swapped: boolean, out: Float32Array) {
  const { radius, wire, turns, kink } = spring, { t, settle, shake } = pose, { high, near, far, bend, arch, leg } = shape(spring, step, pose)
  const long = high + arch + leg, part = long / PARTS, tight = 1 / (wire * 2), soft = 0.09
  // Coils are packed on the two ends, and spread out evenly between them.
  const packed = (s: number) => Math.min(1, 1 - smooth(near - soft, near + soft, s) + smooth(long - far - soft, long - far + soft, s))
  let held = 0
  for (let i = 0; i <= PARTS; i++) held += packed(i * part) * (i && i < PARTS ? 1 : 0.5) * part
  const loose = long - held > 1e-4 ? (turns - held * tight) / (long - held) : tight
  // A shiver runs along the loose coils after each landing, and is gone before the next step.
  const since = (t - LAND) / (1 - LAND), shiver = (since > 0 ? 0.3 * smooth(0, 0.08, since) * (1 - since) ** 3 : 0) + shake * 0.3 * (1 - settle)
  let x = 0, y = 0, count = 0, before = 0
  for (let i = 0; i <= PARTS; i++) {
    const s = i * part, lean = arch > 0 ? bend * clamp((s - high) / arch) : 0, p = packed(s)
    const density = p * tight + (1 - p) * loose * (1 + shiver * Math.sin(s * 9 - since * 26))
    if (i) {
      const middle = arch > 0 ? bend * clamp((s - part / 2 - high) / arch) : 0
      x += Math.sin(middle) * part; y += Math.cos(middle) * part; count += (density + before) / 2 * part
    }
    before = density
    line[i * 4] = x; line[i * 4 + 1] = y; line[i * 4 + 2] = lean; line[i * 4 + 3] = count
  }
  const last = turns * ROUND, scale = count / last
  for (let j = 0, i = 0; j <= last; j++) {
    const want = j * scale
    while (i < PARTS - 1 && line[i * 4 + 7]! < want) i++
    const a = i * 4, b = a + 4, gap = line[b + 3]! - line[a + 3]!, k = gap > 0 ? clamp((want - line[a + 3]!) / gap) : 0
    const lean = lerp(line[a + 2]!, line[b + 2]!, k), sin = Math.sin(lean), cos = Math.cos(lean)
    // Count from the same end of the wire whichever one is planted, so that nothing moves when they swap.
    const at = swapped ? last - j : j, turn = at / ROUND * Math.PI * 2 - Math.PI / 2, side = swapped ? -Math.cos(turn) : Math.cos(turn), z = Math.sin(turn)
    // A stretched coil is slightly narrower: the wire doesn't get any longer.
    const apart = part / gap, bent = kink === undefined ? 1 : 1 + 0.2 * Math.exp(-(((at / last - kink) * turns) ** 2) * 2) * Math.cos(turn)
    const r = Math.sqrt(Math.max(0, radius * radius - (apart / Math.PI / 2) ** 2)) * bent, o = at * STRIDE
    out[o + 3] = side * cos; out[o + 4] = -side * sin; out[o + 5] = z
    out[o] = lerp(line[a]!, line[b]!, k) + r * out[o + 3]!; out[o + 1] = wire + lerp(line[a + 1]!, line[b + 1]!, k) + r * out[o + 4]!; out[o + 2] = r * z
    out[o + 6] = sin; out[o + 7] = cos
  }
}
