import { afterEach, describe, expect, it, vi } from 'vitest'
import { randomOf } from '../random'
import growth, { lay, sprout, standing, stretch, synaptic, trunkOf, wayDown, type Step } from './growth'
import type { Stage } from './world'

// Colors on three axes: whatever is mixed from them adds up to one at most.
const FULL = 200
const colors = { bg: [0, 0, 0], a: [FULL, 0, 0], b: [0, FULL, 0], c: [0, 0, FULL] } as const

/** A canvas that notes what is drawn and refuses anything that is no number or no color of the design. */
function paper() {
  let drawn: string[] = []
  const color = (value: string) => {
    const [r, g, b, alpha] = /^rgba\((.+)\)$/.exec(value)?.[1]?.split(',').map(Number) ?? []
    if (![r, g, b, alpha].every((v) => Number.isFinite(v))) throw new Error(`no color: ${value}`)
    if (r! + g! + b! > FULL + 2 || Math.min(r!, g!, b!) < 0) throw new Error(`not a color of the design: ${value}`)
  }
  const note = (name: string, args: readonly unknown[]) => {
    for (const v of args) if (typeof v === 'number' && !Number.isFinite(v)) throw new Error(`${name}(${args.join()})`)
    drawn.push(`${name}(${args.map((v) => (typeof v === 'number' ? v.toFixed(1) : '')).join()})`)
  }
  const ctx = new Proxy(
    {},
    {
      get: (_, name: string) => (...args: unknown[]) => note(name, args),
      set: (_, name: string, value: unknown) => {
        if (!['fillStyle', 'strokeStyle', 'lineWidth', 'lineCap'].includes(name)) throw new Error(`${name} could leave the colors of the design`)
        if (typeof value === 'string' && value.startsWith('rgba')) {
          color(value)
          drawn.push(value)
        }
        if (typeof value === 'number' && !(value > 0)) throw new Error(`${name} = ${value}`)
        return true
      },
    },
  ) as CanvasRenderingContext2D
  return {
    ctx,
    take: () => {
      const all = drawn
      drawn = []
      return all
    },
  }
}

const stageOf = (w: number, h: number): Stage => ({
  w,
  h,
  colors,
  pointer: { x: -1e4, y: -1e4, here: 0 },
})

/** What a frame shows: the dots, impulses and ends of twigs. */
const parts = (all: string[], name: string) => all.filter((v) => v.startsWith(`${name}(`)).map((v) => v.slice(name.length + 1).split(',').map(parseFloat))

describe('Growth', () => {
  afterEach(() => vi.restoreAllMocks())
  const NOON = 1_800_000_000
  const noon = () => NOON

  /** A bough as it stands on a trunk. */
  const bough = (name: string) => sprout(0.3, 110, 2, 600, randomOf(name))

  it('grows the same bough from the same name, every twig after its parent', () => {
    const twigs = bough('A')
    expect(twigs).toEqual(bough('A'))
    expect(twigs).not.toEqual(bough('B'))
    expect(twigs.length).toBeGreaterThan(8)
    expect(twigs.length).toBeLessThan(40)
    expect(Math.max(...twigs.map((twig) => twig.to))).toBe(1)
    twigs.forEach((twig, i) => {
      expect(twig.parent).toBeLessThan(i)
      if (twig.parent >= 0) expect(twig.from).toBeGreaterThanOrEqual(twigs[twig.parent]!.to)
    })
  })

  it('puts every twig at the end of its parent, and boughs on their trunk', () => {
    const { trunk, joints } = trunkOf(600, randomOf('A'))
    const root = lay(trunk, { x: 100, y: 900 }, 1)
    const laid = [...root, ...joints.flatMap((j, i) => lay(bough(`${i}`), root[j.on]!, 1))]
    expect(joints.length).toBe(4)
    for (const l of laid) expect([l.fromX, l.fromY]).toEqual(l.on ? [l.on.x, l.on.y] : [100, 900])
  })

  it('moves all the time, also when nobody does anything', () => {
    const world = growth(noon)
    const stage = stageOf(1440, 900)
    const { ctx, take } = paper()
    world.begin(stage)
    let last = ''
    for (let i = 0; i < 40; i++) {
      take()
      for (let k = 0; k < 6; k++) world.frame(ctx, stage, (i * 6 + k) / 30, 1 / 30)
      const now = take().join()
      expect(now).not.toBe('')
      expect(now).not.toBe(last)
      last = now
    }
  })

  it('bears everything a person does, in every window', () => {
    const world = growth(noon)
    const { ctx } = paper()
    let t = 0
    for (const [w, h] of [
      [1440, 900],
      [390, 844],
      [444, 228],
      [20, 10],
      [2560, 1300],
    ] as const) {
      const stage = stageOf(w, h)
      world.begin(stage)
      for (let i = 0; i < 120; i++) {
        const p = stage.pointer
        p.here = (i % 50) / 49
        p.x = (i * 37) % (w + 40) - 20
        p.y = (i * 53) % (h + 40) - 20
        if (i % 3 === 0) world.typed?.(p.x, p.y, stage)
        if (i === 40) world.saved?.(stage)
        if (i === 70) world.opened?.(stage)
        const dt = i % 9 ? 1 / 30 : 0.05
        world.frame(ctx, stage, (t += dt), dt)
      }
      world.frame(ctx, stage, t, 0)
      // The still picture for those who want no motion.
      for (let i = 0; i < 30; i++) world.frame(ctx, stage, (t += 1), 1)
    }
  })

  it('leads an impulse from an end down to the foot of the tree', () => {
    const tip = standing(600, randomOf('A'), 100, 900, 1).find((l) => synaptic(l.twig))!
    const way = wayDown(tip)
    expect(way[0]!.slice(0, 2)).toEqual([tip.x, tip.y])
    expect(way.at(-1)![0]).toBeCloseTo(100)
    expect(way.at(-1)![1]).toBeCloseTo(900)
    const long = (part: Step[]) => part.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - part[i]![0], y - part[i]![1]), 0)
    expect(long(stretch(way, 0, 1e4))).toBeCloseTo(long(way))
    expect(long(stretch(way, 70, 130))).toBeCloseTo(60)
    // Before it begins and after it is through there is nothing.
    expect(stretch(way, 0, 0)).toEqual([])
    expect(stretch(way, long(way) + 1, long(way) + 50)).toEqual([])
  })

  const ends = (all: string[]) => parts(all, 'quadraticCurveTo').map((p) => [p[2]!, p[3]!, 0])

  it('stays as it is when another note opens', () => {
    const world = growth(noon)
    const stage = stageOf(1440, 900)
    const { ctx, take } = paper()
    world.begin(stage)
    for (let i = 0; i < 30; i++) world.frame(ctx, stage, i, 1)
    take()
    world.frame(ctx, stage, 30, 0)
    const before = take()
    world.opened?.(stage)
    world.frame(ctx, stage, 30, 0)
    expect(take()).toEqual(before)
  })

  it('is as far after a reload as it was before', () => {
    const stage = stageOf(1440, 900)
    const { ctx, take } = paper()
    const world = growth(noon)
    world.begin(stage)
    for (let i = 1; i <= 200; i++) {
      take()
      world.frame(ctx, stage, i, 1)
    }
    const before = ends(take())
    const again = growth(() => NOON + 200)
    again.begin(stage)
    again.frame(ctx, stage, 200, 0)
    const after = ends(take())
    expect(after.length).toBe(before.length)
    after.forEach(([x, y], i) => expect(Math.hypot(x! - before[i]![0]!, y! - before[i]![1]!)).toBeLessThan(0.5))
  })

  it('never starts over: most of it stands at any time, some of it grows', () => {
    const stage = stageOf(1440, 900)
    const { ctx, take } = paper()
    const world = growth(noon)
    world.begin(stage)
    const counts: number[] = []
    for (let i = 0; i < 1800; i++) {
      take()
      world.frame(ctx, stage, i * 2, 2)
      counts.push(ends(take()).length)
    }
    const most = Math.max(...counts)
    expect(Math.min(...counts)).toBeGreaterThan(most * 0.5)
    expect(new Set(counts).size).toBeGreaterThan(20)
  })

  it('grows, forms synapses, fires, withdraws and grows anew without a jump', () => {
    vi.spyOn(Math, 'random').mockImplementation(randomOf('smooth'))
    const world = growth(noon)
    const stage = stageOf(1440, 900)
    const { ctx, take } = paper()
    world.begin(stage)
    let t = 0
    let synapses = 0
    let ran = 0
    const counts = new Set<number>()
    /** Everything is next to where it just was and hardly larger or smaller; new things begin small. */
    const follows = (now: number[][], before: number[][], step: number, small: number) => {
      ;(now as [number, number, number][]).forEach(([x, y, size], i) => {
        const same = (p?: number[]) => p !== undefined && Math.hypot(p[0]! - x, p[1]! - y) <= step && Math.abs(p[2]! - size) <= small
        // Mostly in the same order as before; else anywhere.
        if (!same(before[i]) && !before.some(same) && (step > 1.5 || size > small)) throw new Error(`at ${t.toFixed(1)} s something of size ${size} jumps to ${x}, ${y}`)
      })
    }
    let before: string[] | null = null
    while (t < 90) {
      const dt = 1 / 30
      const every = (seconds: number) => Math.floor(t / seconds) !== Math.floor((t + dt) / seconds)
      if (every(1.1) && t < 20) world.typed?.(700, 400, stage)
      if (every(20)) world.saved?.(stage)
      if (every(7)) world.opened?.(stage)
      take()
      world.frame(ctx, stage, (t += dt), dt)
      const now = take()
      if (before) {
        follows(parts(now, 'arc'), parts(before, 'arc'), 1, 0.35)
        // What was there goes on or draws back to its parent, and nothing comes from nowhere.
        follows(ends(before), ends(now), 2, 1)
        follows(ends(now), ends(before), 2, 1)
        // An impulse runs on from where it was, or sets off at a synapse.
        const fronts = (all: string[]) => parts(all, 'lineTo')
        const [last, dots] = [fronts(before), parts(before, 'arc')]
        for (const [x, y] of fronts(now) as [number, number][]) {
          const from = (p: number[], reach: number) => Math.hypot(p[0]! - x, p[1]! - y) <= reach
          if (!last.some((p) => from(p, 9)) && !dots.some((p) => from(p, 12))) throw new Error(`at ${t.toFixed(1)} s an impulse jumps to ${x}, ${y}`)
        }
        ran += fronts(now).length ? 1 : 0
      }
      synapses = Math.max(synapses, parts(now, 'arc').length / 2)
      counts.add(ends(now).length)
      before = now
    }
    expect(synapses).toBeGreaterThan(20)
    expect(ran).toBeGreaterThan(200)
    expect(counts.size).toBeGreaterThan(10)
    // Some thousand frames: takes longer where many tests run at once.
  }, 20_000)

  it('keeps its trees when the window changes its size', () => {
    const world = growth(noon)
    const { ctx, take } = paper()
    const stage = stageOf(1440, 900)
    world.begin(stage)
    for (let i = 0; i < 40; i++) world.frame(ctx, stage, i, 1)
    take()
    world.frame(ctx, stage, 40, 0)
    const before = parts(take(), 'arc').length
    world.begin({ ...stage, w: 1300, h: 880 })
    world.frame(ctx, { ...stage, w: 1300, h: 880 }, 40, 0)
    expect(parts(take(), 'arc').length).toBe(before)
  })

  /** What is drawn after a while with the mouse at a place. */
  function seen(x: number, here: number) {
    vi.spyOn(Math, 'random').mockImplementation(randomOf('the same'))
    const world = growth(noon)
    const stage = stageOf(1440, 900)
    Object.assign(stage.pointer, { x, y: 560, here })
    const { ctx, take } = paper()
    world.begin(stage)
    for (let i = 0; i < 20; i++) {
      take()
      world.frame(ctx, stage, i, 1)
    }
    const all = take()
    return { all: all.join(), dots: parts(all, 'arc') }
  }

  it('answers the mouse with a glow, hardly with movement', () => {
    const without = seen(0, 0)
    expect(seen(0, 0).all).toBe(without.all)
    let answers = 0
    for (let x = 60; x < 1440; x += 110) {
      const { all, dots } = seen(x, 1)
      if (all !== without.all) answers++
      expect(dots.length).toBe(without.dots.length)
      dots.forEach(([px, py], i) => expect(Math.hypot(px! - without.dots[i]![0]!, py! - without.dots[i]![1]!)).toBeLessThan(6))
    }
    expect(answers).toBeGreaterThan(2)
  })
})
