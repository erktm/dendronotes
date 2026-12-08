// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { hitAll } from './hit'
import { approxMeasure } from './render'
import {
  type Element,
  type FrameEl,
  type LinearEl,
  type Scene,
  type ShapeEl,
  add,
  align,
  bounds,
  copies,
  distribute,
  emptyScene,
  enclose,
  find,
  group,
  move,
  orderFrames,
  outermost,
  remove,
  reorder,
  sanitizeScene,
  setLocked,
  settle,
  ungroup,
  unitOf,
  unitsOf,
  withContents,
} from './scene'
import { parseDrawing, toSVG } from './svg'

function rect(id: string, x: number, y: number, w = 100, h = 60, extra: Partial<ShapeEl> = {}): ShapeEl {
  return { id, type: 'rect', x, y, w, h, stroke: 'ink', fill: 'none', width: 2, dash: 'solid', seed: 1, rounded: false, flip: false, text: '', font: 'sans', size: 20, align: 'center', ...extra }
}

function frame(id: string, x: number, y: number, w: number, h: number, extra: Partial<FrameEl> = {}): FrameEl {
  return { id, type: 'frame', x, y, w, h, stroke: 'blue', fill: 'none', width: 2, dash: 'dashed', seed: 1, rounded: true, text: 'VLAN 20', font: 'sans', size: 14, align: 'left', ...extra }
}

function arrow(id: string, from: string | null, to: string | null): LinearEl {
  return {
    id, type: 'arrow', points: [[0, 0], [10, 10]], path: 'straight', start: from ? { id: from } : null, end: to ? { id: to } : null,
    startHead: 'none', endHead: 'arrow', stroke: 'ink', width: 2, dash: 'solid', seed: 2, text: '', font: 'sans', size: 20, align: 'center',
  }
}

const scene = (...els: Element[]): Scene => add(emptyScene(), ...els)
const box = (s: Scene, id: string) => bounds(find(s, id)!, s)
const ids = (...xs: string[]) => new Set(xs)

describe('aligning', () => {
  const s = scene(rect('a', 0, 0, 100, 40), rect('b', 50, 100, 60, 80), rect('c', 200, 30, 20, 20))
  const units = [['a'], ['b'], ['c']]

  it('lines up with the outermost side', () => {
    const left = align(s, units, 'left')
    expect(['a', 'b', 'c'].map((id) => box(left, id).x)).toEqual([0, 0, 0])
    const right = align(s, units, 'right')
    expect(['a', 'b', 'c'].map((id) => box(right, id).x + box(right, id).w)).toEqual([220, 220, 220])
    const top = align(s, units, 'top')
    expect(['a', 'b', 'c'].map((id) => box(top, id).y)).toEqual([0, 0, 0])
    const bottom = align(s, units, 'bottom')
    expect(['a', 'b', 'c'].map((id) => box(bottom, id).y + box(bottom, id).h)).toEqual([180, 180, 180])
  })

  it('lines up the middles', () => {
    const c = align(s, units, 'center')
    expect(['a', 'b', 'c'].map((id) => box(c, id).x + box(c, id).w / 2)).toEqual([110, 110, 110])
    const m = align(s, units, 'middle')
    expect(['a', 'b', 'c'].map((id) => box(m, id).y + box(m, id).h / 2)).toEqual([90, 90, 90])
  })

  it('moves a group as one', () => {
    const g = scene(rect('a', 0, 0), rect('b', 200, 50), rect('c', 400, 300))
    const out = align(g, [['a', 'b'], ['c']], 'top')
    expect(box(out, 'a').y).toBe(0)
    expect(box(out, 'b').y).toBe(50)
    expect(box(out, 'c').y).toBe(0)
  })

  it('keeps arrows on their elements', () => {
    const t = scene(rect('a', 0, 0), rect('b', 300, 200), arrow('l', 'a', 'b'))
    const out = align(t, [['a'], ['b'], ['l']], 'top')
    expect(box(out, 'b').y).toBe(0)
    const l = find(out, 'l') as LinearEl
    expect(l.start?.id).toBe('a')
    expect(l.end?.id).toBe('b')
    expect(l.points[1]![1]).toBe(30)
  })

  it('needs two units', () => {
    expect(align(s, [['a']], 'left')).toBe(s)
  })
})

describe('distributing', () => {
  it('leaves equal gaps between the outermost ones', () => {
    const s = scene(rect('a', 0, 0, 100), rect('b', 130, 0, 40), rect('c', 400, 0, 100), rect('d', 300, 0, 60))
    const out = distribute(s, [['a'], ['b'], ['c'], ['d']], 'x')
    expect(box(out, 'a').x).toBe(0)
    expect(box(out, 'c').x).toBe(400)
    // 500 wide, 300 of boxes: three gaps of 66.67.
    expect(box(out, 'b').x).toBeCloseTo(166.67, 1)
    expect(box(out, 'd').x).toBeCloseTo(273.33, 1)
  })

  it('steps evenly between middles where they overlap', () => {
    const s = scene(rect('a', 0, 0, 10, 200), rect('b', 0, 20, 10, 200), rect('c', 0, 300, 10, 200))
    const out = distribute(s, [['a'], ['b'], ['c']], 'y')
    expect(box(out, 'b').y + 100).toBe(250)
  })

  it('needs three units', () => {
    const s = scene(rect('a', 0, 0), rect('b', 300, 0))
    expect(distribute(s, [['a'], ['b']], 'x')).toBe(s)
  })
})

describe('groups', () => {
  it('are picked as one, and entered one level at a time', () => {
    let s = scene(rect('a', 0, 0), rect('b', 200, 0), rect('c', 400, 0), rect('d', 600, 0))
    s = group(s, ids('a', 'b'))
    s = group(s, ids('a', 'b', 'c'))
    const outer = find(s, 'a')!.groups![1]!
    expect(unitOf(s, find(s, 'a')!).sort()).toEqual(['a', 'b', 'c'])
    expect(unitOf(s, find(s, 'd')!)).toEqual(['d'])
    // Entered: the inner group, then the element itself.
    expect(unitOf(s, find(s, 'a')!, outer).sort()).toEqual(['a', 'b'])
    expect(unitOf(s, find(s, 'c')!, outer)).toEqual(['c'])
    expect(unitOf(s, find(s, 'a')!, find(s, 'a')!.groups![0]!)).toEqual(['a'])
    expect(unitsOf(s, ids('a', 'b', 'c', 'd'))).toEqual([['a', 'b', 'c'], ['d']])
  })

  it('made inside an entered group lie within it', () => {
    let s = scene(rect('a', 0, 0), rect('b', 200, 0), rect('c', 400, 0))
    s = group(s, ids('a', 'b', 'c'))
    const outer = find(s, 'a')!.groups![0]!
    s = group(s, ids('a', 'b'), outer)
    expect(find(s, 'a')!.groups![1]).toBe(outer)
    expect(find(s, 'c')!.groups).toEqual([outer])
  })

  it('end only as a whole, the outermost first', () => {
    let s = scene(rect('a', 0, 0), rect('b', 200, 0), rect('c', 400, 0))
    s = group(s, ids('a', 'b'))
    s = group(s, ids('a', 'b', 'c'))
    expect(ungroup(s, ids('a', 'b'))).toBe(s)
    s = ungroup(s, ids('a', 'b', 'c'))
    expect(find(s, 'c')!.groups).toBeUndefined()
    expect(find(s, 'a')!.groups).toHaveLength(1)
    s = ungroup(s, ids('a', 'b'))
    expect(find(s, 'a')!).not.toHaveProperty('groups')
  })

  it('end when one element is left', () => {
    let s = group(scene(rect('a', 0, 0), rect('b', 200, 0)), ids('a', 'b'))
    s = remove(s, ids('b'))
    expect(find(s, 'a')!).not.toHaveProperty('groups')
  })

  it('copied whole become new groups; copied within a group stay in it', () => {
    let s = scene(rect('a', 0, 0), rect('b', 200, 0), rect('c', 400, 0))
    s = group(s, ids('a', 'b'))
    const g = find(s, 'a')!.groups![0]!
    const whole = copies([find(s, 'a')!, find(s, 'b')!], 20, s)
    expect(whole[0]!.groups![0]).not.toBe(g)
    expect(whole[0]!.groups).toEqual(whole[1]!.groups)
    const part = copies([find(s, 'a')!], 20, s)
    expect(part[0]!.groups).toEqual([g])
  })
})

describe('locks', () => {
  it('keep elements from being picked until unlocked', () => {
    const s = setLocked(scene(rect('a', 0, 0, 100, 100, { fill: 'blue' })), ids('a'), true)
    expect(find(s, 'a')!.locked).toBe(true)
    expect(hitAll(s, [50, 50], 2, approxMeasure)).toEqual([])
    expect(hitAll(s, [50, 50], 2, approxMeasure, true).map((e) => e.id)).toEqual(['a'])
    const open = setLocked(s, ids('a'), false)
    expect(find(open, 'a')!).not.toHaveProperty('locked')
    expect(hitAll(open, [50, 50], 2, approxMeasure).map((e) => e.id)).toEqual(['a'])
  })
})

describe('frames', () => {
  const base = () => scene(frame('f', 0, 0, 400, 300), rect('a', 20, 40), rect('b', 600, 40), arrow('l', 'a', 'b'))

  it('take in what is drawn wholly inside them', () => {
    const s = enclose(base(), 'f')
    expect(find(s, 'a')!.frame).toBe('f')
    expect(find(s, 'b')!.frame).toBeUndefined()
    // The arrow's middle lies outside.
    expect(find(s, 'l')!.frame).toBeUndefined()
  })

  it('move what lies in them, and lines follow', () => {
    const s = move(enclose(base(), 'f'), ids('f'), 50, 10)
    expect(box(s, 'a')).toMatchObject({ x: 70, y: 50 })
    expect(box(s, 'b')).toMatchObject({ x: 600, y: 40 })
    const l = find(s, 'l') as LinearEl
    expect(l.start?.id).toBe('a')
    expect(l.end?.id).toBe('b')
  })

  it('take in an element dropped into them and let go of one dragged out', () => {
    let s = enclose(base(), 'f')
    s = settle(move(s, ids('b'), -500, 100), ['b'])
    expect(find(s, 'b')!.frame).toBe('f')
    s = settle(move(s, ids('a'), 0, 500), ['a'])
    expect(find(s, 'a')!).not.toHaveProperty('frame')
  })

  it('nest: an element goes into the smallest frame, a frame into the one around it', () => {
    let s = scene(frame('outer', 0, 0, 600, 400), frame('inner', 50, 50, 200, 200), rect('a', 80, 100, 40, 40))
    s = enclose(enclose(s, 'outer'), 'inner')
    expect(find(s, 'inner')!.frame).toBe('outer')
    expect(find(s, 'a')!.frame).toBe('inner')
    expect([...withContents(s, ['outer'])].sort()).toEqual(['a', 'inner', 'outer'])
    expect(outermost(s, ids('outer', 'inner', 'a'))).toEqual(['outer'])
    s = move(s, ids('outer'), 10, 0)
    expect(box(s, 'a').x).toBe(90)
  })

  it('lie below what is in them', () => {
    let s = scene(rect('a', 20, 40), frame('f', 0, 0, 400, 300, { fill: 'blue' }))
    s = enclose(s, 'f')
    expect(s.elements.map((e) => e.id)).toEqual(['f', 'a'])
    // Sending a member back takes the frame along below it.
    s = add(s, rect('z', 900, 900))
    s = reorder(s, ids('a'), 'back')
    expect(s.elements.map((e) => e.id)).toEqual(['f', 'a', 'z'])
    // Bringing the frame to the front brings what is in it too.
    s = reorder(scene(...s.elements.slice(0, 2), rect('z', 900, 900)), ids('f'), 'front')
    expect(s.elements.map((e) => e.id)).toEqual(['z', 'f', 'a'])
  })

  it('removed, leave what was in them in the frame around', () => {
    let s = scene(frame('outer', 0, 0, 600, 400), frame('inner', 50, 50, 200, 200), rect('a', 80, 100, 40, 40))
    s = enclose(enclose(s, 'outer'), 'inner')
    s = remove(s, ids('inner'))
    expect(find(s, 'a')!.frame).toBe('outer')
  })

  it('are picked at their outline and title, not inside', () => {
    const s = enclose(base(), 'f')
    expect(hitAll(s, [200, 0], 3, approxMeasure).map((e) => e.id)).toEqual(['f'])
    expect(hitAll(s, [30, 15], 3, approxMeasure).map((e) => e.id)).toEqual(['f'])
    expect(hitAll(s, [300, 250], 3, approxMeasure)).toEqual([])
    expect(hitAll(s, [20, 60], 3, approxMeasure).map((e) => e.id)).toEqual(['a'])
  })

  it('copied with what is in them stay its frame', () => {
    const s = enclose(base(), 'f')
    const made = copies([find(s, 'f')!, find(s, 'a')!], 20, s)
    expect(made[1]!.frame).toBe(made[0]!.id)
    expect(copies([find(s, 'a')!], 20, s)[0]).not.toHaveProperty('frame')
  })
})

describe('untrusted scenes with groups, locks and frames', () => {
  it('keep them when they make sense', () => {
    const s = sanitizeScene({
      version: 1,
      elements: [
        { id: 'a', type: 'rect', x: 10, y: 10, w: 20, h: 20, frame: 'f', groups: ['g', 'g', 'bad id!', 7], locked: true },
        { id: 'f', type: 'frame', x: 0, y: 0, w: 100, h: 100, text: 'Cluster', fill: 'green', align: 'sideways' },
        { id: 'b', type: 'rect', x: 10, y: 10, w: 20, h: 20, frame: 'a', locked: 'yes' },
        { id: 'c', type: 'rect', x: 10, y: 10, w: 20, h: 20, frame: 'missing' },
      ],
    })!
    // The frame comes first: below what lies in it.
    expect(s.elements.map((e) => e.id)).toEqual(['f', 'a', 'b', 'c'])
    expect(find(s, 'a')).toMatchObject({ frame: 'f', groups: ['g'], locked: true })
    expect(find(s, 'f')).toMatchObject({ type: 'frame', text: 'Cluster', fill: 'green', align: 'left', rounded: false })
    // Only frames hold elements, and only real values lock.
    expect(find(s, 'b')).not.toHaveProperty('frame')
    expect(find(s, 'b')).not.toHaveProperty('locked')
    expect(find(s, 'c')).not.toHaveProperty('frame')
  })

  it('cut frames that hold each other', () => {
    const s = sanitizeScene({
      version: 1,
      elements: [
        { id: 'p', type: 'frame', x: 0, y: 0, w: 100, h: 100, frame: 'q' },
        { id: 'q', type: 'frame', x: 0, y: 0, w: 100, h: 100, frame: 'p' },
        { id: 'r', type: 'frame', x: 0, y: 0, w: 100, h: 100, frame: 'r' },
        { id: 'x', type: 'rect', x: 0, y: 0, w: 10, h: 10, frame: 'q' },
      ],
    })!
    expect(find(s, 'p')).not.toHaveProperty('frame')
    expect(find(s, 'q')!.frame).toBe('p')
    expect(find(s, 'r')).not.toHaveProperty('frame')
    expect(find(s, 'x')!.frame).toBe('q')
    expect(orderFrames(s)).toBe(s)
  })

  it('survive a file', () => {
    let s = scene(frame('f', 0, 0, 400, 300), rect('a', 20, 40), rect('b', 200, 40))
    s = setLocked(group(enclose(s, 'f'), ids('a', 'b')), ids('b'), true)
    expect(parseDrawing(toSVG(s, approxMeasure))).toEqual(s)
  })
})
