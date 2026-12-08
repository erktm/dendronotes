import { describe, expect, it } from 'vitest'
import { bendAt, bindTargetAt, elementsIn, hitAll, hitTest, lineHandleAt, lineHandles, onLineLabel, resizeBox } from './hit'
import type { Pt } from './geometry'
import { approxMeasure } from './render'
import { type Element, type IconEl, type LinearEl, type ShapeEl, add, bindBox, emptyScene } from './scene'

function shape(id: string, x: number, y: number, extra: Partial<ShapeEl> = {}): ShapeEl {
  return {
    id, type: 'rect', x, y, w: 100, h: 100, stroke: 'ink', fill: 'none', width: 2, dash: 'solid', seed: 1, rounded: false, flip: false,
    text: '', font: 'sans', size: 20, align: 'center', ...extra,
  }
}

const scene = (...els: Element[]) => add(emptyScene(), ...els)

function icon(id: string, name: string, x: number, y: number, w = 100, h = 100): IconEl {
  return { id, type: 'icon', icon: name, x, y, w, h, stroke: 'ink', width: 2, dash: 'solid', seed: 1 }
}

describe('hits', () => {
  it('pick an icon where it is drawn, so what lies next to it stays reachable', () => {
    // A wide icon in a square box: its lines fill the width, not the height.
    const cloud = icon('c', 'cloud', 0, 0)
    const drawn = bindBox(cloud)
    expect(drawn.w).toBeGreaterThan(95)
    expect(drawn.h).toBeLessThan(80)
    const s = scene(cloud)
    expect(hitTest(s, [50, 50], 2, approxMeasure)?.id).toBe('c')
    expect(hitTest(s, [50, 3], 2, approxMeasure)).toBeNull()
  })

  it('list everything under the pointer, topmost first', () => {
    const s = scene(shape('a', 0, 0, { fill: 'blue' }), icon('i', 'server', 20, 20, 60, 60), shape('b', 30, 30, { fill: 'red', w: 20, h: 20 }))
    expect(hitAll(s, [40, 40], 2, approxMeasure).map((e) => e.id)).toEqual(['b', 'i', 'a'])
  })

  it('find the topmost element', () => {
    const s = scene(shape('a', 0, 0, { fill: 'blue' }), shape('b', 50, 50, { fill: 'red' }))
    expect(hitTest(s, [60, 60], 4, approxMeasure)?.id).toBe('b')
    expect(hitTest(s, [10, 10], 4, approxMeasure)?.id).toBe('a')
    expect(hitTest(s, [300, 300], 4, approxMeasure)).toBeNull()
  })

  it('pick empty shapes at their outline, so what lies inside stays reachable', () => {
    const s = scene(shape('frame', 0, 0))
    expect(hitTest(s, [50, 50], 4, approxMeasure)).toBeNull()
    expect(hitTest(s, [1, 50], 4, approxMeasure)?.id).toBe('frame')
    const labelled = scene(shape('box', 0, 0, { text: 'hi' }))
    expect(hitTest(labelled, [50, 50], 4, approxMeasure)?.id).toBe('box')
  })

  it('find what a line can stick to', () => {
    const s = scene(shape('a', 0, 0), { ...shape('e', 200, 0), type: 'ellipse' })
    expect(bindTargetAt(s, [50, 50], 8, new Set())?.id).toBe('a')
    expect(bindTargetAt(s, [104, 50], 8, new Set())?.id).toBe('a')
    expect(bindTargetAt(s, [202, 2], 8, new Set())).toBeNull() // outside the ellipse's corner
    expect(bindTargetAt(s, [50, 50], 8, new Set(['a']))).toBeNull()
  })

  it('select what lies completely inside a frame', () => {
    const s = scene(shape('a', 0, 0), shape('b', 150, 0))
    expect(elementsIn(s, { x: -10, y: -10, w: 200, h: 200 })).toEqual(['a'])
  })
})

describe('resizing', () => {
  const b = { x: 0, y: 0, w: 100, h: 50 }
  it('moves only the dragged sides', () => {
    expect(resizeBox(b, 'se', [200, 80], false)).toEqual({ x: 0, y: 0, w: 200, h: 80 })
    expect(resizeBox(b, 'w', [-50, 999], false)).toEqual({ x: -50, y: 0, w: 150, h: 50 })
    expect(resizeBox(b, 'n', [999, 120], false)).toEqual({ x: 0, y: 46, w: 100, h: 4 })
  })

  it('keeps the proportions when asked', () => {
    const r = resizeBox(b, 'se', [300, 60], true)
    expect(r.w / r.h).toBeCloseTo(2)
    expect([r.x, r.y]).toEqual([0, 0])
    const e = resizeBox(b, 'e', [200, 0], true)
    expect(e).toEqual({ x: 0, y: -25, w: 200, h: 100 })
  })
})

describe('handles of a line', () => {
  const base = { stroke: 'ink', width: 2, dash: 'solid', seed: 1, text: '', font: 'sans', size: 20, align: 'center', start: null, end: null, startHead: 'none', endHead: 'arrow' } as const
  const line = (path: LinearEl['path'], points: Pt[]): LinearEl => ({ ...base, id: 'l', type: 'arrow', path, points })

  it('are the ends, the points and places for new ones', () => {
    const l = line('straight', [[0, 0], [100, 0], [100, 100]])
    const hs = lineHandles(l, scene(l), 30)
    expect(hs.filter((h) => h.kind === 'end').map((h) => h.p)).toEqual([[0, 0], [100, 100]])
    expect(hs.filter((h) => h.kind === 'point')).toEqual([{ kind: 'point', index: 1, p: [100, 0], implicit: false }])
    expect(hs.filter((h) => h.kind === 'add').map((h) => [h.index, h.p])).toEqual([[1, [50, 0]], [2, [100, 50]]])
    // Short pieces get no handle in the middle.
    expect(lineHandles(l, scene(l), 200).some((h) => h.kind === 'add')).toBe(false)
  })

  it('show the bow of a curve, and the pieces of right angles', () => {
    const c = line('curved', [[0, 0], [100, 0]])
    expect(lineHandles(c, scene(c), 30).find((h) => h.kind === 'point')).toEqual({ kind: 'point', index: 1, p: [50, -20], implicit: true })
    const e = line('elbow', [[0, 0], [200, 100]])
    const segs = lineHandles(e, scene(e), 30).filter((h) => h.kind === 'segment')
    expect(segs.map((h) => h.kind === 'segment' && h.level)).toEqual([true, false, true])
  })

  it('take hold where a line is dragged', () => {
    const s = line('straight', [[0, 0], [100, 0]])
    expect(bendAt(s, scene(s), [40, 3], 10)).toEqual({ kind: 'add', index: 1, p: [40, 3] })
    const c = line('curved', [[0, 0], [100, 0]])
    expect(bendAt(c, scene(c), [80, -5], 10)).toMatchObject({ kind: 'point', index: 1, implicit: true })
    const e = line('elbow', [[0, 0], [200, 100]])
    expect(bendAt(e, scene(e), [100, 60], 10)).toMatchObject({ kind: 'segment', index: 1, level: false })
    expect(lineHandleAt(lineHandles(s, scene(s), 30), [98, 2], 10)).toMatchObject({ kind: 'end', which: 1 })
  })
})

describe('turned elements', () => {
  it('are hit where they lie turned', () => {
    // A flat bar turned a quarter stands upright around its middle (50, 50).
    const bar = shape('b', 0, 40, { h: 20, fill: 'blue', angle: 90 })
    const s = scene(bar)
    expect(hitTest(s, [50, 10], 1, approxMeasure)?.id).toBe('b')
    expect(hitTest(s, [10, 50], 1, approxMeasure)).toBeNull()
    expect(bindTargetAt(s, [50, 95], 1, new Set())?.id).toBe('b')
    expect(bindTargetAt(s, [95, 50], 1, new Set())).toBeNull()
  })

  it('hit a turned label where it lies turned', () => {
    const l: LinearEl = {
      id: 'l', type: 'line', points: [[0, 0], [200, 0]], path: 'straight', start: null, end: null, startHead: 'none', endHead: 'none',
      stroke: 'ink', width: 2, dash: 'solid', seed: 1, text: 'long label text', font: 'sans', size: 20, align: 'center',
      label: { at: 0.5, off: [0, 0], angle: 90 },
    }
    const s = scene(l)
    expect(onLineLabel(l, s, approxMeasure, [100, -50])).toBe(true)
    expect(onLineLabel(l, s, approxMeasure, [160, 0])).toBe(false)
  })
})
