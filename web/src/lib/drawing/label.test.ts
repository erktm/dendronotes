import { describe, expect, it } from 'vitest'
import { corners, insideOutline } from './geometry'
import { newShape } from './create'
import { LINE_HEIGHT, type Prim, approxMeasure, shapeLabel } from './render'
import { type Element, SHAPE_TYPES, type ShapeEl, FLIPPABLE, emptyScene, outlineOf, sanitizeScene } from './scene'
import { DEFAULT_STYLE, VALIGNS, type VAlign, keysOf, restyle, styleOf } from './style'

const shape = (type: ShapeEl['type'], valign: VAlign, extra: Partial<ShapeEl> = {}): ShapeEl => ({
  ...newShape(type, { x: 100, y: 50, w: 200, h: 140 }, { ...DEFAULT_STYLE, size: 14, valign }),
  text: 'Host',
  ...extra,
})

/** The box the lines of a label cover. */
function covered(el: ShapeEl) {
  const p = shapeLabel(el, approxMeasure) as Prim
  const lh = el.size * LINE_HEIGHT
  const w = Math.max(...p.lines!.map((l) => approxMeasure(l.text, el.font, el.size)))
  const x = p.lines![0]!.x
  const left = p.attrs['text-anchor'] === 'start' ? x : p.attrs['text-anchor'] === 'end' ? x - w : x - w / 2
  // The baseline sits 0.35 of the size below the middle of a line.
  return { x: left, y: p.lines![0]!.y - el.size * 0.35 - lh / 2, w, h: p.lines!.length * lh }
}

const kinds = SHAPE_TYPES.flatMap((type) => (FLIPPABLE.has(type) ? [{ type, flip: false }, { type, flip: true }] : [{ type, flip: false }]))

describe('the text of a shape', () => {
  it.each(kinds)('sits at the top, in the middle or at the bottom, inside a $type (flipped: $flip)', ({ type, flip }) => {
    for (const align of ['left', 'center', 'right'] as const) {
      const [top, middle, bottom] = VALIGNS.map((v) => {
        const el = shape(type, v, { flip, align })
        const box = covered(el)
        for (const c of corners(box)) expect(insideOutline(c, el, outlineOf(el)), `${v} ${align}: ${c}`).toBe(true)
        return box.y
      })
      expect(top).toBeLessThan(middle! - 5)
      expect(bottom).toBeGreaterThan(middle! + 5)
    }
  })

  it('keeps a distance from the edge of a rectangle, however many lines it has', () => {
    for (const text of ['one', 'one\ntwo', 'one\ntwo\nthree']) {
      expect(covered(shape('rect', 'top', { text })).y).toBeCloseTo(58)
      const low = covered(shape('rect', 'bottom', { text }))
      expect(low.y + low.h).toBeCloseTo(182)
    }
  })

  it('is centered wherever it should go once it is too tall', () => {
    const text = Array(12).fill('line').join('\n')
    const [top, middle, bottom] = VALIGNS.map((v) => covered(shape('rect', v, { text })).y)
    expect(top).toBeCloseTo(middle!)
    expect(bottom).toBeCloseTo(middle!)
  })

  it('stores its place only when it is not the middle', () => {
    expect('valign' in shape('rect', 'middle')).toBe(false)
    const low = restyle(shape('rect', 'middle'), { valign: 'bottom' }, approxMeasure) as ShapeEl
    expect(low.valign).toBe('bottom')
    expect('valign' in restyle(low, { valign: 'middle' }, approxMeasure)).toBe(false)
    expect(styleOf(low).valign).toBe('bottom')
    expect(styleOf(shape('rect', 'middle')).valign).toBe('middle')
  })

  it('is the only text with such a place', () => {
    const line = { type: 'line' } as Element
    expect(keysOf(shape('cloud', 'top'))).toContain('valign')
    for (const type of ['line', 'text', 'frame', 'image', 'icon', 'pen'] as const) expect(keysOf({ ...line, type } as Element)).not.toContain('valign')
  })

  it('reads only places it knows from a file', () => {
    const read = (valign: unknown) => sanitizeScene({ ...emptyScene(), elements: [{ ...shape('rect', 'middle'), valign }] })!.elements[0] as ShapeEl
    expect(read('top').valign).toBe('top')
    for (const bad of ['middle', 'sideways', 3, null]) expect('valign' in read(bad)).toBe(false)
  })
})
