// Growth: a few dendrites beside the notes. They belong to the app, not to a
// note: whatever opens, they stand where they are. Every now and then one of
// their boughs withdraws and grows anew in another shape, each in its own
// time, so something always grows a little and nothing ever starts over.
//
// Some ends carry a synapse; now and then one fires, and its impulse runs down
// to the trunk. Writing lets the boughs grow a little faster, and the twigs
// around the mouse take on color. It is a picture: the synapses are not those
// of a note.
//
// How a bough looks follows from the time it has, and that from the clock:
// after a reload and in every tab it is the same. Nothing appears or changes
// its speed from one frame to the next (growth.test.ts).
import { randomOf } from '../random'
import { between, clamp, drift, ease, mix, paint, TAU, type Stage, type World } from './world'

export interface Twig {
  /** Index in the same list; -1 for the first. */
  parent: number
  /** Against its parent. */
  angle: number
  length: number
  width: number
  depth: number
  /** The part of the growth in which it grows. */
  from: number
  to: number
  tip: boolean
  seed: number
}
interface Bough {
  /** The twig of the trunk it stands on, and how it goes on from there. */
  on: number
  angle: number
  length: number
  twigs: Twig[]
  /** Seconds it has, of those one life lasts. */
  time: number
  lasts: number
  /** The lives before this one. */
  life: number
  seed: string
}
interface Tree {
  /** Where it stands and how high it is, as parts of the window. */
  at: number
  tall: number
  /** The height its twigs were made for. */
  height: number
  trunk: Twig[]
  boughs: Bough[]
  sway: number
}
interface Impulse {
  /** The end it starts from. */
  twig: Twig
  /** Seconds since the synapse fired; below 0 it is still to come. */
  time: number
}

const DEEPEST = 6
/** The boughs begin at this depth; what is below stays. */
const BOUGHS = 2

/** How a twig forks: the angle and the length of both sides. */
function fork(random: () => number): [angle: number, part: number][] {
  const spread = between(0.32, 0.56, random)
  const lean = between(0.3, 0.7, random)
  return [
    [-spread * lean * 2, between(0.7, 0.88, random)],
    [spread * (1 - lean) * 2, between(0.7, 0.88, random)],
  ]
}

const twigOf = (parent: number, angle: number, length: number, depth: number, height: number, random: () => number): Twig => ({
  parent,
  angle,
  length,
  width: Math.max(height * 0.015 * 0.7 ** depth, 1.1),
  depth,
  from: 0,
  to: 1,
  tip: depth === DEEPEST || length < 14,
  seed: random(),
})

/** A twig with everything that grows on it; the same random numbers make the same one. */
export function sprout(angle: number, length: number, depth: number, height: number, random: () => number): Twig[] {
  const twigs: Twig[] = []
  const add = (parent: number, angle: number, length: number, depth: number, from: number) => {
    const twig = { ...twigOf(parent, angle, length, depth, height, random), from, to: from + length }
    const self = twigs.push(twig) - 1
    if (twig.tip) return
    fork(random).forEach(([turn, part], side) => add(self, turn, length * part, depth + 1, twig.to + (side ? between(0, 14, random) : 0)))
  }
  add(-1, angle, length, depth, 0)
  const all = twigs.reduce((max, t) => Math.max(max, t.to), 0)
  return twigs.map((t) => ({ ...t, from: t.from / all, to: t.to / all }))
}

/** A twig in its place: from where to where, and how much of it is there. */
export interface Laid {
  twig: Twig
  /** The one it stands on. */
  on: Laid | null
  fromX: number
  fromY: number
  x: number
  y: number
  angle: number
  shown: number
}

const straight = () => 0

/** Puts twigs in their places, the first at a point or on another twig, every other at the end of its parent. */
export function lay(twigs: Twig[], start: { x: number; y: number } | Laid, scale: number, grown = 1, bend: (twig: Twig) => number = straight): Laid[] {
  const out: Laid[] = []
  const base = 'twig' in start ? start : null
  for (const twig of twigs) {
    const on = twig.parent < 0 ? base : out[twig.parent]!
    const { x, y } = on ?? start
    const angle = (on?.angle ?? -Math.PI / 2) + twig.angle + bend(twig)
    const shown = clamp((grown - twig.from) / (twig.to - twig.from), 0, 1)
    const length = twig.length * scale * shown
    out.push({ twig, on, fromX: x, fromY: y, x: x + Math.cos(angle) * length, y: y + Math.sin(angle) * length, angle, shown })
  }
  return out
}

/** The trunk of a tree, and where its boughs go on. */
export function trunkOf(height: number, random: () => number): { trunk: Twig[]; joints: { on: number; angle: number; length: number }[] } {
  const trunk = [twigOf(-1, between(-0.1, 0.1, random), height * 0.25, 0, height, random)]
  const joints: { on: number; angle: number; length: number }[] = []
  for (let i = 0; i < trunk.length; i++) {
    const { length, depth } = trunk[i]!
    for (const [angle, part] of fork(random)) {
      if (depth + 1 === BOUGHS) joints.push({ on: i, angle, length: length * part })
      else trunk.push(twigOf(i, angle, length * part, depth + 1, height, random))
    }
  }
  return { trunk, joints }
}

/** A whole tree, fully grown (for the previews in the settings). */
export function standing(height: number, random: () => number, x: number, y: number, scale: number): Laid[] {
  const { trunk, joints } = trunkOf(height, random)
  const laid = lay(trunk, { x, y }, scale)
  return [...laid, ...joints.flatMap((j) => lay(sprout(j.angle, j.length, BOUGHS, height, random), laid[j.on]!, scale))]
}

/** The point a twig bends towards. */
export const bow = ({ fromX, fromY, x, y }: Laid): [number, number] => [(fromX + x) / 2 + (y - fromY) * 0.09, (fromY + y) / 2 - (x - fromX) * 0.09]

/** Whether an end carries a synapse. */
export const synaptic = (twig: Twig) => twig.tip && twig.seed < 0.36

/** A place on the way of an impulse, and how wide the twig is there. */
export type Step = [x: number, y: number, width: number]

/** The way of an impulse: from an end down to the foot of the tree. */
export function wayDown(tip: Laid): Step[] {
  const way: Step[] = [[tip.x, tip.y, tip.twig.width]]
  for (let l: Laid | null = tip; l; l = l.on) {
    const [bx, by] = bow(l)
    for (let k = 1; k <= 6; k++) {
      const t = k / 6
      const [p, q, r] = [(1 - t) ** 2, 2 * t * (1 - t), t * t]
      way.push([p * l.x + q * bx + r * l.fromX, p * l.y + q * by + r * l.fromY, l.twig.width])
    }
  }
  return way
}

/** The part of a way between two distances from its beginning. */
export function stretch(way: Step[], from: number, to: number): Step[] {
  const out: Step[] = []
  let gone = 0
  for (let i = 1; i < way.length && gone < to; i++) {
    const [[x, y], [X, Y, width]] = [way[i - 1]!, way[i]!]
    const long = Math.hypot(X - x, Y - y)
    const at = (d: number): Step => [x + ((X - x) * (d - gone)) / long, y + ((Y - y) * (d - gone)) / long, width]
    if (long > 0 && gone + long > from) {
      if (!out.length) out.push(at(Math.max(from, gone)))
      out.push(at(Math.min(to, gone + long)))
    }
    gone += long
  }
  return out
}

/** Seconds a bough grows and withdraws; in between it stands for some minutes. */
const GROWS = 40
const WITHDRAWS = 26
const STANDS = [150, 260] as const
/** Seconds a synapse takes to form once its twig is there, and to let go before the bough withdraws. */
const FORMS = 6
const LEAVES = 4
/** Growing slows down toward the end instead of stopping. */
const SLOWS = 1.5
const grownAt = ({ time, lasts }: Bough) =>
  time < GROWS ? 1 - (1 - time / GROWS) ** SLOWS : 1 - ease(clamp((time - lasts + WITHDRAWS) / WITHDRAWS, 0, 1))
/** How much of its synapse an end has. */
function formed({ time, lasts }: Bough, twig: Twig): number {
  const there = GROWS * (1 - (1 - twig.to) ** (1 / SLOWS))
  const late = twig.seed * 8
  return Math.min(clamp((time - there - late) / FORMS, 0, 1), clamp((lasts - WITHDRAWS - time - late) / LEAVES, 0, 1))
}

/** Seconds a synapse glows when it fires, and until its impulse sets off. */
const GLOWS = 1.8
const SETS_OFF = 0.6
/** Pixels an impulse runs per second, and how long it is. */
const SPEED = 95
const TAIL = 54
const IMPULSES = 5

/** The clock says how far every bough is. */
export default function growth(clock: () => number = () => Date.now() / 1000): World {
  let trees: Tree[] = []
  let impulses: Impulse[] = []
  /** The synapses that can fire. */
  let ready: Twig[] = []
  let next = 3
  let upright: boolean | null = null
  // How much writing hurries the growth: the wish for it fades, the speed follows softly.
  let wish = 0
  let haste = 0

  /** The shape of a bough in its present life. */
  function shape(bough: Bough, height: number) {
    const random = randomOf(`${bough.seed}/${bough.life}`)
    bough.twigs = sprout(bough.angle + between(-0.12, 0.12, random), bough.length * between(0.9, 1.1, random), BOUGHS, height, random)
  }

  function plant({ w, h }: Stage) {
    const now = clock()
    // Beside the note, not behind it; on phones only at the edges.
    const places = w < h ? [[0.06, 0.3], [0.95, 0.4]] : [[0.05, 0.36], [0.25, 0.5], [0.91, 0.62]]
    trees = places.map(([at, tall], sway) => {
      const seed = `tree ${places.length}/${sway}`
      const random = randomOf(seed)
      const height = Math.max(h * tall!, 1)
      const { trunk, joints } = trunkOf(height, random)
      const boughs = joints.map((joint, i) => {
        const lasts = GROWS + between(...STANDS, random) + WITHDRAWS
        const since = now + between(0, lasts, random)
        const bough: Bough = { ...joint, twigs: [], lasts, time: since % lasts, life: Math.floor(since / lasts), seed: `${seed}/${i}` }
        shape(bough, height)
        return bough
      })
      return { at: at!, tall: tall!, height, trunk, boughs, sway }
    })
    impulses = []
    ready = []
  }
  function fire(time = 0) {
    const twig = ready[Math.floor(Math.random() * ready.length)]
    if (twig && impulses.length < IMPULSES && !impulses.some((i) => i.twig === twig)) impulses.push({ twig, time })
  }

  return {
    begin(stage) {
      // Another size of the same window: the trees stay and only fit in.
      if (upright !== stage.w < stage.h) plant(stage)
      upright = stage.w < stage.h
    },
    opened: () => fire(),
    typed() {
      wish = 1
    },
    saved() {
      fire()
      fire(-0.9)
    },
    frame(ctx, { w, h, colors, pointer }, t, dt) {
      wish = Math.max(wish - dt * 0.5, 0)
      haste += (wish - haste) * Math.min(dt * 1.5, 1)
      next -= dt
      if (next <= 0) {
        next = between(3.5, 7)
        fire()
      }
      for (const i of impulses) i.time += dt
      ready = []

      const { a: fine, b: trunk, c: signal } = colors
      const wind = drift(t * 0.22, 1) * 0.3
      /** How near the mouse is, 0 to 1. */
      const near = (x: number, y: number) => pointer.here * ease(clamp(1 - Math.hypot(x - pointer.x, y - pointer.y) / 170, 0, 1))
      const line = (l: Laid) => {
        ctx.moveTo(l.fromX, l.fromY)
        ctx.quadraticCurveTo(...bow(l), l.x, l.y)
      }
      const dot = (x: number, y: number, size: number) => {
        ctx.moveTo(x + size, y)
        ctx.arc(x, y, size, 0, TAU)
      }

      for (const tree of trees) {
        const scale = (h * tree.tall) / tree.height
        const bend = (twig: Twig) => drift(t * 0.45, twig.seed + tree.sway) * 0.012 * (twig.depth + 1) + wind * 0.02 * (twig.depth + 0.6)
        const root = lay(tree.trunk, { x: w * tree.at, y: h + 6 }, scale, 1, bend)
        const parts: { bough: Bough | null; grown: number; laid: Laid[] }[] = [{ bough: null, grown: 1, laid: root }]
        for (const bough of tree.boughs) {
          bough.time += dt * (bough.time < GROWS ? 1 + haste : 1)
          if (bough.time >= bough.lasts) {
            bough.time %= bough.lasts
            bough.life++
            shape(bough, tree.height)
          }
          const grown = grownAt(bough)
          parts.push({ bough, grown, laid: lay(bough.twigs, root[bough.on]!, scale, grown, bend) })
        }

        // Twigs of one kind are drawn at once; those that change or feel the mouse, one by one.
        ctx.lineCap = 'round'
        const own: { l: Laid; close: number; width: number }[] = []
        for (let depth = 0; depth <= DEEPEST; depth++) {
          ctx.beginPath()
          for (const { grown, laid } of parts) {
            for (const l of laid) {
              if (l.twig.depth !== depth || l.shown <= 0) continue
              const close = near(l.x, l.y)
              if (grown < 1 || close > 0.01) own.push({ l, close, width: l.twig.width * scale * (0.6 + 0.4 * grown) * (0.55 + 0.45 * l.shown) })
              else {
                line(l)
                ctx.lineWidth = l.twig.width * scale
              }
            }
          }
          ctx.strokeStyle = paint(depth <= BOUGHS ? trunk : fine)
          ctx.stroke()
        }
        for (const { l, close, width } of own) {
          ctx.strokeStyle = paint(mix(l.twig.depth <= BOUGHS ? trunk : fine, signal, close * 0.6))
          ctx.lineWidth = width
          ctx.beginPath()
          line(l)
          ctx.stroke()
        }

        // An impulse colors the twigs it runs through, most in front.
        const running = impulses.flatMap((i) => {
          const tip = parts.flatMap((p) => p.laid).find((l) => l.twig === i.twig)
          return tip ? [{ ...i, tip }] : []
        })
        ctx.lineCap = 'butt'
        for (const { tip, time } of running) {
          const front = (time - SETS_OFF) * SPEED
          if (front <= 0) continue
          const way = wayDown(tip)
          const starts = ease(clamp(front / TAIL, 0, 1))
          for (let k = 0; k < 9; k++) {
            const part = stretch(way, Math.max(front - (TAIL * (9 - k)) / 9, 0), Math.max(front - (TAIL * (8 - k)) / 9, 0))
            if (part.length < 2) continue
            ctx.strokeStyle = paint(signal, ((k + 1) / 9) * starts)
            ctx.lineWidth = Math.max(part.at(-1)![2] * scale, 1.6) + 0.8
            ctx.beginPath()
            part.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
            ctx.stroke()
          }
        }

        // A synapse: the end of the twig swells, and across a gap the knob of
        // another cell comes to meet it.
        for (const { bough, laid } of parts) {
          if (!bough) continue
          for (const l of laid) {
            if (!synaptic(l.twig)) continue
            const part = formed(bough, l.twig)
            if (part <= 0) continue
            if (part === 1) ready.push(l.twig)
            const swells = ease(clamp(part * 1.6, 0, 1))
            const comes = ease(clamp(part * 1.6 - 0.6, 0, 1))
            const fired = running.find((r) => r.twig === l.twig)
            const glow = fired ? Math.sin(Math.PI * clamp(fired.time / GLOWS, 0, 1)) ** 2 : 0
            ctx.fillStyle = paint(mix(fine, signal, glow))
            ctx.beginPath()
            dot(l.x, l.y, 2 * swells)
            ctx.fill()
            if (comes <= 0) continue
            const away = 6.6 + (1 - comes) * 5
            ctx.fillStyle = paint(signal)
            ctx.beginPath()
            dot(l.x + Math.cos(l.angle) * away, l.y + Math.sin(l.angle) * away, 2.9 * comes * (1 + near(l.x, l.y) * 0.2 + glow * 0.35))
            ctx.fill()
          }
        }
      }
      // Gone once all of it has left the trunk.
      impulses = impulses.filter((i) => i.time < SETS_OFF + (h + TAIL) / SPEED)
    },
  }
}
