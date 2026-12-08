import { describe, expect, it } from 'vitest'
import { keysOf } from './style'
import {
  BIND_GAP,
  type IconEl,
  type ImageEl,
  LIMITS,
  type LinePath,
  type LinearEl,
  SHAPE_TYPES,
  type Scene,
  type ShapeEl,
  add,
  bindBox,
  bindingAt,
  bounds,
  copies,
  emptyScene,
  find,
  fit,
  move,
  outlineOf,
  remove,
  reorder,
  replace,
  route,
  sanitizeScene,
  setAngle,
  trace,
  turn,
} from './scene'
import { type Pt, insideOutline, normAngle, outlineDist, turnPt } from './geometry'
import { random, sketchEllipse, sketchLines } from './sketch'
import { builtinIcon, iconBounds, pathPoints } from './icons'

function rect(id: string, x: number, y: number, w = 100, h = 60): ShapeEl {
  return { id, type: 'rect', x, y, w, h, stroke: 'ink', fill: 'none', width: 2, dash: 'solid', seed: 1, rounded: false, flip: false, text: '', font: 'sans', size: 20, align: 'center' }
}

function arrow(id: string, from: string | null, to: string | null, path: LinePath = 'straight', through: Pt[] = []): LinearEl {
  return {
    id, type: 'arrow', points: [[0, 0], ...through, [10, 10]], path, start: from ? { id: from } : null, end: to ? { id: to } : null,
    startHead: 'none', endHead: 'arrow', stroke: 'ink', width: 2, dash: 'solid', seed: 2, text: '', font: 'sans', size: 20, align: 'center',
  }
}

const scene = (...els: Parameters<typeof add>[1][]): Scene => add(emptyScene(), ...els)
// Ends keep the gap along the line, which is a little less across the outline.
const near = (d: number) => d > BIND_GAP / 2 && d <= BIND_GAP + 0.01
const line = (s: Scene, id: string) => find(s, id) as LinearEl
const ends = (s: Scene, id: string): [Pt, Pt] => {
  const pts = line(s, id).points
  return [pts[0]!, pts[pts.length - 1]!]
}
const rightAngled = (pts: readonly Pt[]) => pts.every((b, i) => i === 0 || b[0] === pts[i - 1]![0] || b[1] === pts[i - 1]![1])
const shape = (s: Scene, id: string) => find(s, id) as ShapeEl

describe('lines between shapes', () => {
  it('end on the outlines, a gap away', () => {
    const s = scene(rect('a', 0, 0), rect('b', 300, 0), arrow('l', 'a', 'b'))
    const [p, q] = ends(s, 'l')
    expect(p).toEqual([100 + BIND_GAP, 30])
    expect(q).toEqual([300 - BIND_GAP, 30])
  })

  it('follow a shape that moves', () => {
    let s = scene(rect('a', 0, 0), rect('b', 300, 0), arrow('l', 'a', 'b'))
    s = move(s, new Set(['b']), 0, 200)
    const [p, q] = ends(s, 'l')
    expect(near(outlineDist(p, shape(s, 'a'), 'rect'))).toBe(true)
    expect(near(outlineDist(q, shape(s, 'b'), 'rect'))).toBe(true)
    expect(q[1]).toBeGreaterThan(150)
  })

  it('stick to ellipses and diamonds', () => {
    const e = { ...rect('e', 300, 0), type: 'ellipse' as const }
    const d = { ...rect('d', 0, 200), type: 'diamond' as const }
    const s = scene(e, d, arrow('l', 'd', 'e'))
    const [p, q] = ends(s, 'l')
    expect(near(outlineDist(p, d, 'diamond'))).toBe(true)
    expect(near(outlineDist(q, e, 'ellipse'))).toBe(true)
  })

  it('stick to the outline of every shape, from every side', () => {
    for (const type of SHAPE_TYPES) {
      for (const flip of [false, true]) {
        const target = { ...rect('t', 0, 0, 140, 100), type, flip: flip && (type === 'triangle' || type === 'parallelogram') }
        const o = outlineOf(target)
        expect(insideOutline([70, 50], target, o), `${o} contains its middle`).toBe(true)
        const corners: [number, number][] = [[1, 1], [139, 1], [139, 99], [1, 99]]
        if (o !== 'rect') expect(corners.some((c) => !insideOutline(c, target, o)), `${o} leaves a corner free`).toBe(true)
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2
          const from = rect('f', 70 + Math.cos(a) * 400 - 10, 50 + Math.sin(a) * 400 - 10, 20, 20)
          const s = scene(target, from, arrow('l', 'f', 't'))
          const q = ends(s, 'l')[1]
          // The gap is kept along the line, so across slanted sides it is less.
          const d = outlineDist(q, target, o)
          expect(d > 1 && d <= BIND_GAP + 0.01, `${o} at ${i * 30}°: ${d}`).toBe(true)
          expect(insideOutline(q, target, o), `${o} at ${i * 30}° outside`).toBe(false)
        }
      }
    }
  })

  it('stay bound when moved, on their own or along', () => {
    const s = scene(rect('a', 0, 0), rect('b', 300, 0), arrow('l', 'a', 'b', 'straight', [[200, -100]]))
    const both = move(s, new Set(['a', 'b', 'l']), 50, 50)
    expect(line(both, 'l').start).toEqual({ id: 'a' })
    expect(line(both, 'l').points[1]).toEqual([250, -50])
    // On its own, the ends keep to their shapes while the corner moves.
    const alone = move(s, new Set(['l']), 0, 100)
    expect(line(alone, 'l').start).toEqual({ id: 'a' })
    expect(line(alone, 'l').end).toEqual({ id: 'b' })
    expect(line(alone, 'l').points[1]).toEqual([200, 0])
    expect(near(outlineDist(ends(alone, 'l')[0], shape(alone, 'a'), 'rect'))).toBe(true)
    expect(near(outlineDist(ends(alone, 'l')[1], shape(alone, 'b'), 'rect'))).toBe(true)
  })

  it('come loose when their shape is removed', () => {
    const s = remove(scene(rect('a', 0, 0), rect('b', 300, 0), arrow('l', 'a', 'b')), new Set(['b']))
    expect(line(s, 'l').end).toBeNull()
    expect(line(s, 'l').start).toEqual({ id: 'a' })
  })

  it('route elbow lines at right angles from the facing sides', () => {
    const s = scene(rect('a', 0, 0), rect('b', 400, 100), arrow('l', 'a', 'b', 'elbow'))
    const pts = route(line(s, 'l'), s)
    expect(pts).toHaveLength(4)
    expect(pts[0]).toEqual([100 + BIND_GAP, 30])
    expect(pts.at(-1)).toEqual([400 - BIND_GAP, 130])
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1]!, pts[i]!]
      expect(a[0] === b[0] || a[1] === b[1]).toBe(true)
    }
  })
})

describe('lines stuck to a spot', () => {
  it('stay at that spot of the outline while things move', () => {
    const a = rect('a', 0, 0)
    const b = rect('b', 300, 0)
    // Dropped at the top right corner area of b, not near its middle.
    const end = bindingAt(b, [390, 5])
    expect(end.at).toBeDefined()
    let s = scene(a, b, { ...arrow('l', 'a', null), end })
    const q = ends(s, 'l')[1]
    expect(q[1]).toBeLessThan(0) // above b's top edge, a gap away
    expect(q[0]).toBeGreaterThan(350)
    // Moving a does not slide the end round b: it keeps its spot.
    s = move(s, new Set(['a']), 0, 300)
    expect(ends(s, 'l')[1]).toEqual(q)
    // Moving b takes the spot along.
    s = move(s, new Set(['b']), 50, 0)
    expect(ends(s, 'l')[1]).toEqual([q[0] + 50, q[1]])
  })

  it('face the other end when dropped near the middle', () => {
    expect(bindingAt(rect('b', 300, 0), [352, 28]).at).toBeUndefined()
  })

  it('leave elbow lines from the nearest side, at the spot', () => {
    const b = rect('b', 300, 0)
    const end = bindingAt(b, [330, 58]) // near the bottom edge
    const s = scene(rect('a', 0, 0), b, { ...arrow('l', 'a', null, 'elbow'), end })
    const pts = route(line(s, 'l'), s)
    expect(pts.at(-1)).toEqual([330, 60 + BIND_GAP])
  })

  it('survive copies and files', () => {
    const s = scene(rect('a', 0, 0), rect('b', 300, 0), { ...arrow('l', 'a', 'b'), end: { id: 'b', at: [1, 0.25] } })
    const [, , cl] = copies(s.elements, 10)
    expect((cl as LinearEl).end?.at).toEqual([1, 0.25])
    const read = sanitizeScene(JSON.parse(JSON.stringify(s)))!
    expect((read.elements[2] as LinearEl).end).toEqual({ id: 'b', at: [1, 0.25] })
    const bad = sanitizeScene({ ...JSON.parse(JSON.stringify(s)), elements: [s.elements[0], s.elements[1], { ...s.elements[2], end: { id: 'b', at: [2, 'x'] } }] })!
    expect((bad.elements[2] as LinearEl).end).toEqual({ id: 'b' })
  })
})

describe('the course of lines', () => {
  it('runs straight through points of its own, with the ends facing them', () => {
    const s = scene(rect('a', 0, 0), rect('b', 300, 0), arrow('l', 'a', 'b', 'straight', [[50, -200]]))
    const [p] = ends(s, 'l')
    // The start leaves a's top toward the point above it.
    expect(p[1]).toBeLessThan(0)
    expect(route(line(s, 'l'), s)).toEqual(line(s, 'l').points)
  })

  it('bows gently between two ends, and curves through points', () => {
    const s = scene(rect('a', 0, 0), rect('b', 300, 0), arrow('l', 'a', 'b', 'curved'))
    const r = route(line(s, 'l'), s)
    expect(r).toHaveLength(3)
    expect(r[1]![1]).toBeLessThan(30) // the bow, above the way from a to b
    const box = bounds(line(s, 'l'), s)
    expect(box.y).toBeLessThan(0)
    // The course hit and bounds go by follows the curve closely.
    expect(trace(line(s, 'l'), s).length).toBeGreaterThan(10)
    const through = scene(rect('a', 0, 0), rect('b', 300, 0), arrow('l', 'a', 'b', 'curved', [[200, 200]]))
    expect(route(line(through, 'l'), through)).toEqual(line(through, 'l').points)
  })

  it('keeps right angles with corners of its own while shapes move', () => {
    let s = scene(rect('a', 0, 0), rect('b', 400, 300), arrow('l', 'a', 'b', 'elbow', [[200, 30], [200, 330]]))
    expect(rightAngled(route(line(s, 'l'), s))).toBe(true)
    expect(ends(s, 'l')[0]).toEqual([100 + BIND_GAP, 30])
    s = move(s, new Set(['a']), 0, 50)
    const r = route(line(s, 'l'), s)
    expect(rightAngled(r)).toBe(true)
    expect(r[0]).toEqual([100 + BIND_GAP, 80])
    expect(r[1]).toEqual([200, 80])
    expect(line(s, 'l').points).toHaveLength(4)
    // Moved along with its shapes, the line keeps its corners where they were relative to them.
    const all = move(s, new Set(['a', 'b', 'l']), 10, 10)
    expect(line(all, 'l').points[1]).toEqual([210, 90])
  })

  it('scales all its points', () => {
    const l = arrow('l', null, null, 'straight', [[5, 0]])
    const f = fit(l, { x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 0, w: 20, h: 20 }) as LinearEl
    expect(f.points).toEqual([[0, 0], [10, 0], [20, 20]])
  })

  it('keeps its label where it was put', () => {
    let s = scene(rect('a', 0, 0), rect('b', 300, 0), { ...arrow('l', 'a', 'b'), text: 'yes', label: { at: 0.25, off: [0, -20] } })
    s = replace(s, line(s, 'l'))
    const read = sanitizeScene(JSON.parse(JSON.stringify(s)))!
    expect((read.elements[2] as LinearEl).label).toEqual({ at: 0.25, off: [0, -20] })
    const bad = sanitizeScene({ ...JSON.parse(JSON.stringify(s)), elements: [s.elements[0], s.elements[1], { ...s.elements[2], label: { at: 7, off: 'x' } }] })!
    expect((bad.elements[2] as LinearEl).label).toEqual({ at: 1, off: [0, 0] })
    const none = sanitizeScene({ ...JSON.parse(JSON.stringify(s)), elements: [{ ...s.elements[2], label: undefined }] })!
    expect('label' in none.elements[0]!).toBe(false)
  })

  it('reads files from before curves', () => {
    const old = sanitizeScene({
      version: 1,
      elements: [
        { ...arrow('e', null, null), elbow: true, path: undefined },
        { ...arrow('s', null, null), path: 'zigzag' },
        { ...arrow('m', null, null), points: Array.from({ length: LIMITS.linePoints + 50 }, (_, i) => [i, 0]) },
        { ...arrow('x', null, null), points: [[0, 0], 'x', null] },
      ],
    })!
    expect((old.elements[0] as LinearEl).path).toBe('elbow')
    expect((old.elements[1] as LinearEl).path).toBe('straight')
    expect((old.elements[2] as LinearEl).points).toHaveLength(LIMITS.linePoints)
    expect(old.elements.map((e) => e.id)).toEqual(['e', 's', 'm'])
  })
})

describe('icons', () => {
  const icon = (name: string, w = 120, h = 120): IconEl => ({ id: 'i', type: 'icon', icon: name, x: 0, y: 0, w, h, stroke: 'ink', width: 2, dash: 'solid', seed: 1 })

  it('know where their lines lie on the grid', () => {
    // The task icon is a square from 4.5 to 19.5.
    const b = iconBounds(builtinIcon('task')!)
    expect(b.x).toBeCloseTo(4.5)
    expect(b.w).toBeCloseTo(15)
    // Arcs and curves count with their whole length.
    const circle = pathPoints('M12 4a8 8 0 1 1 0 16a8 8 0 1 1 0-16z')
    expect(Math.max(...circle.map((p) => p[0]))).toBeCloseTo(20, 1)
  })

  it('fill their box, and lines stick to what is drawn', () => {
    const area = bindBox(icon('task'))
    expect(area).toEqual({ x: 0, y: 0, w: 120, h: 120 })
    const s = scene({ ...icon('cloud'), x: 300 }, rect('a', 0, 30), arrow('l', 'a', 'i'))
    const drawn = bindBox(find(s, 'i') as IconEl)
    const q = ends(s, 'l')[1]
    expect(q[0]).toBeCloseTo(drawn.x - BIND_GAP, 0)
  })

  it('every built-in one has a drawing that fills some of the grid', () => {
    for (const name of ['task', 'cloud', 'router', 'switch', 'globe', 'database']) {
      const b = iconBounds(builtinIcon(name)!)
      expect(b.x, name).toBeGreaterThanOrEqual(0)
      expect(b.x + b.w, name).toBeLessThanOrEqual(24)
      expect(b.w * b.h, name).toBeGreaterThan(20)
    }
  })
})

describe('editing', () => {
  it('copies keep bindings among the copies only', () => {
    const s = scene(rect('a', 0, 0), rect('b', 300, 0), arrow('l', 'a', 'b'))
    const [ca, cl] = copies([find(s, 'a')!, find(s, 'l')!], 20)
    expect(ca!.id).not.toBe('a')
    expect((cl as LinearEl).start).toEqual({ id: ca!.id })
    expect((cl as LinearEl).end).toBeNull()
  })

  it('reorders', () => {
    const s = scene(rect('a', 0, 0), rect('b', 0, 0), rect('c', 0, 0))
    const ids = (x: Scene) => x.elements.map((e) => e.id).join('')
    expect(ids(reorder(s, new Set(['a']), 'front'))).toBe('bca')
    expect(ids(reorder(s, new Set(['c']), 'back'))).toBe('cab')
    expect(ids(reorder(s, new Set(['a']), 'forward'))).toBe('bac')
    expect(ids(reorder(s, new Set(['c']), 'backward'))).toBe('acb')
  })
})

describe('untrusted scenes', () => {
  it('keep only what is known and in range', () => {
    const s = sanitizeScene({
      version: 1,
      sketchy: 'yes',
      elements: [
        { id: 'a', type: 'rect', x: 1e12, y: 'x', w: -5, h: 10, stroke: 'javascript:alert(1)', fill: 'url(#x)', text: 'a\u0000b', onclick: 'x' },
        { id: 'a', type: 'rect' },
        { id: 'bad id!', type: 'rect' },
        { id: 's', type: 'script' },
        { id: 'i', type: 'image', file: 'missing' },
        { id: 'l', type: 'arrow', points: [[0, 0], [5, 5]], start: { id: 'gone' }, end: { id: 'a' }, endHead: 'spear' },
        { id: 'p', type: 'pen', points: [[0, 0], 'x', [1, NaN]] },
      ],
    })!
    expect(s.sketchy).toBe(false)
    expect(s.elements.map((e) => e.id)).toEqual(['a', 'l', 'p'])
    const a = s.elements[0] as ShapeEl
    expect([a.x, a.y, a.w, a.stroke, a.fill, a.text]).toEqual([1e6, 0, 0, 'ink', 'none', 'ab'])
    expect('onclick' in a).toBe(false)
    const l = s.elements[1] as LinearEl
    expect([l.start, l.end, l.endHead]).toEqual([null, { id: 'a' }, 'arrow'])
    expect((s.elements[2] as { points: unknown }).points).toEqual([[0, 0], [1, 0]])
  })

  it('turn over only triangles and parallelograms', () => {
    const s = sanitizeScene({
      version: 1,
      elements: ['triangle', 'parallelogram', 'hexagon', 'cloud'].map((type) => ({ id: type, type, x: 0, y: 0, w: 10, h: 10, flip: true })),
    })!
    expect(s.elements.map((e) => [e.type, (e as ShapeEl).flip])).toEqual([
      ['triangle', true],
      ['parallelogram', true],
      ['hexagon', false],
      ['cloud', false],
    ])
  })

  it('take a single-color picture only when it says so', () => {
    const files = { ok: { src: 'data:image/png;base64,iVBORw0KGgo=', w: 1, h: 1 } }
    const s = sanitizeScene(
      {
        version: 1,
        elements: [true, 'yes', undefined].map((mono, i) => ({ id: `p${i}`, type: 'image', file: 'ok', x: 0, y: 0, w: 10, h: 10, stroke: 'blue', mono })),
      },
      files,
    )!
    expect(s.elements.map((e) => (e as ImageEl).mono)).toEqual([true, false, false])
    // Only a single-color picture takes a color in the properties panel.
    expect(keysOf(s.elements[0]!)).toContain('stroke')
    expect(keysOf(s.elements[1]!)).not.toContain('stroke')
  })

  it('keep pictures only as data:image URLs', () => {
    const files = {
      ok: { src: 'data:image/png;base64,iVBORw0KGgo=', w: 1, h: 1 },
      evil: { src: 'https://evil.example/x.png', w: 1, h: 1 },
      html: { src: 'data:text/html;base64,PHNjcmlwdD4=', w: 1, h: 1 },
    }
    const s = sanitizeScene(
      {
        version: 1,
        elements: ['ok', 'evil', 'html'].map((file) => ({ id: file, type: 'image', file, x: 0, y: 0, w: 10, h: 10 })),
      },
      files,
    )!
    expect(s.elements.map((e) => e.id)).toEqual(['ok'])
    expect(Object.keys(s.files)).toEqual(['ok'])
  })

  it('refuse what is not a scene', () => {
    for (const raw of [null, [], 'x', { version: 2, elements: [] }, { version: 1 }]) expect(sanitizeScene(raw)).toBeNull()
  })
})

describe('sketchy strokes', () => {
  it('are the same for the same seed', () => {
    expect(sketchLines([[0, 0], [100, 0], [100, 50]], 7, true)).toBe(sketchLines([[0, 0], [100, 0], [100, 50]], 7, true))
    expect(sketchEllipse(0, 0, 40, 20, 3)).toBe(sketchEllipse(0, 0, 40, 20, 3))
    expect(sketchLines([[0, 0], [100, 0]], 7)).not.toBe(sketchLines([[0, 0], [100, 0]], 8))
  })

  it('draw from a repeatable sequence', () => {
    const [a, b] = [random(42), random(42)]
    for (let i = 0; i < 5; i++) expect(a()).toBe(b())
  })
})

describe('turning', () => {
  const turned = (el: ShapeEl, angle: number): ShapeEl => ({ ...el, angle })
  const close = (p: Pt, q: Pt) => {
    expect(p[0]).toBeCloseTo(q[0], 1)
    expect(p[1]).toBeCloseTo(q[1], 1)
  }

  it('keeps angles between 0 and 360 degrees, clockwise', () => {
    expect(normAngle(-90)).toBe(270)
    expect(normAngle(720)).toBe(0)
    expect(normAngle(45.123)).toBe(45.12)
    close(turnPt([10, 0], [0, 0], 90), [0, 10])
  })

  it('covers the corners of a turned shape', () => {
    const b = bounds(turned(rect('a', 0, 0, 100, 60), 90), emptyScene())
    expect(b.x).toBeCloseTo(20)
    expect(b.y).toBeCloseTo(-20)
    expect(b.w).toBeCloseTo(60)
    expect(b.h).toBeCloseTo(100)
  })

  it('docks lines to the outline as it is turned', () => {
    // Turned upright, the wide shape stands tall: its right side is at 80.
    const s = scene(turned(rect('a', 0, 0, 100, 60), 90), rect('b', 300, 0), arrow('l', 'a', 'b'))
    const [p] = ends(s, 'l')
    close(p, [80 + BIND_GAP, 30])
  })

  it('turns a spot of the outline with its element', () => {
    // The middle of the right side, turned a quarter clockwise, is the middle of the bottom.
    const a = turned(rect('a', 0, 0, 100, 60), 90)
    const s = scene(a, { ...arrow('l', null, null), start: { id: 'a', at: [1, 0.5] } })
    close(ends(s, 'l')[0], [50, 80 + BIND_GAP])
    expect(bindingAt(a, [50, 80])).toEqual({ id: 'a', at: [1, 0.5] })
  })

  it('turns a selection around its middle, each element as much, and keeps lines bound', () => {
    const s = scene(rect('a', 0, 0), rect('b', 200, 0), arrow('l', 'a', 'b'))
    const t = turn(s, new Set(['a', 'b']), [150, 30], 90)
    expect(shape(t, 'a')).toMatchObject({ x: 100, y: -100, w: 100, h: 60, angle: 90 })
    expect(shape(t, 'b')).toMatchObject({ x: 100, y: 100, angle: 90 })
    // The line now runs down from a to b.
    const [p, q] = ends(t, 'l')
    close(p, [150, -20 + BIND_GAP])
    close(q, [150, 80 - BIND_GAP])
    expect(shape(turn(t, new Set(['a']), [150, -70], -90), 'a').angle).toBeUndefined()
  })

  it('turns the label of a line along with it, where it sits by the line', () => {
    const l = { ...arrow('l', null, null), points: [[0, 0], [200, 0]] as Pt[], text: 'path', label: { at: 0.5, off: [0, -20] as Pt } }
    const t = line(turn(scene(l), new Set(['l']), [100, 0], 90), 'l')
    expect(t.points).toEqual([[100, -100], [100, 100]])
    expect(t.label).toEqual({ at: 0.5, off: [20, 0], angle: 90 })
  })

  it('sets the angle of each element around its own middle, and of the labels of lines', () => {
    const l = { ...arrow('l', null, null), text: 'path' }
    const bare = arrow('m', null, null)
    let s = setAngle(scene(rect('a', 0, 0), rect('b', 200, 0, 50, 50), l, bare), new Set(['a', 'b', 'l', 'm']), 45)
    expect(shape(s, 'a')).toMatchObject({ x: 0, y: 0, angle: 45 })
    expect(shape(s, 'b')).toMatchObject({ x: 200, y: 0, angle: 45 })
    expect(line(s, 'l').label).toEqual({ at: 0.5, off: [0, 0], angle: 45 })
    expect(line(s, 'm').label).toBeUndefined()
    s = setAngle(s, new Set(['a']), (now) => now - 90)
    expect(shape(s, 'a').angle).toBe(315)
    expect(shape(setAngle(s, new Set(['a']), 0), 'a').angle).toBeUndefined()
  })

  it('fits a turned element into a new box, keeping its angle', () => {
    // Twice as wide: the turned shape, standing tall, gets twice as thick.
    const a = turned(rect('a', 0, 0, 100, 60), 90)
    const from = bounds(a, emptyScene())
    const f = fit(a, from, { ...from, w: from.w * 2 }) as ShapeEl
    expect(f).toMatchObject({ x: 30, y: -30, w: 100, h: 120, angle: 90 })
    const b = bounds(f, emptyScene())
    expect(b.x).toBeCloseTo(from.x)
    expect(b.w).toBeCloseTo(from.w * 2)
  })

  it('reads angles from files: only of what can turn, and only when turned', () => {
    const s = sanitizeScene({
      version: 1,
      elements: [
        { ...rect('a', 0, 0), angle: -90 },
        { ...rect('b', 0, 0), angle: 720 },
        { ...rect('c', 0, 0), angle: 'up' },
        { id: 'f', type: 'frame', x: 0, y: 0, w: 10, h: 10, angle: 30 },
        { ...arrow('l', null, null), angle: 30, text: 'x', label: { at: 0.5, off: [0, 0], angle: 400 } },
      ],
    })!
    expect(shape(s, 'a').angle).toBe(270)
    expect('angle' in shape(s, 'b')).toBe(false)
    expect('angle' in shape(s, 'c')).toBe(false)
    expect('angle' in find(s, 'f')!).toBe(false)
    expect('angle' in line(s, 'l')).toBe(false)
    expect(line(s, 'l').label).toEqual({ at: 0.5, off: [0, 0], angle: 40 })
  })
})
