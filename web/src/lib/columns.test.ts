import { describe, expect, it } from 'vitest'
import { columnWidth, FRESH, NARROWEST, pulledTo, readColumns, usualWidth, widest } from './columns'

describe('the columns beside a view', () => {
  it('start narrower where there is less room', () => {
    expect([usualWidth('left', 1200), usualWidth('right', 1200)]).toEqual([240, 280])
    expect([usualWidth('left', 1488), usualWidth('right', 1488)]).toEqual([280, 320])
  })

  it('leave the larger part to the view, whatever was chosen in a wider window', () => {
    for (const room of [1120, 1280, 1700]) {
      const sides = columnWidth(900, 'left', room, true) + columnWidth(900, 'right', room, true)
      expect(sides).toBeLessThanOrEqual(room * 0.6)
    }
    expect(columnWidth(300, 'left', 1488, true)).toBe(300)
    expect(columnWidth(null, 'right', 780, false)).toBe(280)
  })

  it('stay readable, and close when a list is pulled past that', () => {
    expect(columnWidth(40, 'left', 1200, true)).toBe(NARROWEST)
    expect(pulledTo(130, 'left', 1200, true, true)).toBe(NARROWEST)
    expect(pulledTo(80, 'left', 1200, true, true)).toBeNull()
    expect(pulledTo(-20, 'right', 1200, true, false)).toBe(NARROWEST)
    expect(pulledTo(5000, 'right', 1200, true, true)).toBe(widest(1200, true))
  })

  it('come back as they were kept, and fresh when that makes no sense', () => {
    const kept = { left: 210, right: null, in: false, out: true, drawing: true }
    expect(readColumns(JSON.stringify(kept))).toEqual(kept)
    for (const raw of [null, '', '{', 'null', '7', '[]', '{"left":"wide","right":-3,"in":1}']) expect(readColumns(raw)).toEqual(FRESH)
  })
})
