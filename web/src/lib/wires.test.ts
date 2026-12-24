import { describe, expect, it } from 'vitest'
import { bend, level, spread, wall } from './wires'

describe('bend', () => {
  it('is a straight line at the same height', () => {
    expect(bend(10, 50, 40, 50.4, 80)).toBe('M10 50.4H80')
  })
  it('goes down or up a lane with round corners', () => {
    expect(bend(0, 0, 40, 100, 80)).toBe('M0 0H31Q40 0 40 9V91Q40 100 49 100H80')
    expect(bend(0, 100, 40, 0, 80)).toBe('M0 100H31Q40 100 40 91V9Q40 0 49 0H80')
  })
  it('makes the corners smaller when there is little room', () => {
    expect(bend(0, 0, 40, 8, 80)).toBe('M0 0H36Q40 0 40 4V4Q40 8 44 8H80')
  })
})

describe('spread', () => {
  const rows = (k: number) => Array<number>(k).fill(30)
  it('leaves rows where they belong when nothing is in the way', () => {
    expect(spread([100, 200, 300], rows(3), 50, 500)).toEqual([100, 200, 300])
  })
  it('pushes rows apart that belong to the same line', () => {
    expect(spread([100, 100, 110], rows(3), 50, 500)).toEqual([100, 130, 160])
  })
  it('keeps rows in view whose link is scrolled away', () => {
    expect(spread([-400, -380, 200, 900, 950], rows(5), 50, 500)).toEqual([50, 80, 200, 470, 500])
  })
  it('gives taller rows more room', () => {
    expect(spread([100, 100], [50, 30], 50, 500)).toEqual([100, 150])
  })
  it('keeps rows beside lines of text that stand a little closer', () => {
    expect(spread([100, 127.5, 155, 182.5], rows(4), 50, 500)).toEqual([100, 127.5, 155, 182.5])
    // Two in the first line push the others on, but no further apart.
    expect(spread([100, 100, 127, 154], rows(4), 50, 500)).toEqual([100, 130, 157, 184])
    expect(spread([100, 127], [50, 30], 50, 500)).toEqual([100, 150])
  })
  it('says when the rows do not fit', () => {
    expect(spread(rows(20), rows(20), 50, 500)).toBeNull()
    expect(spread([], [], 50, 500)).toEqual([])
  })
})

describe('level', () => {
  it('begins at the row when that is close by', () => {
    expect(level(100, [103])).toBe(103)
    expect(level(100, [91, 121])).toBe(91)
    expect(level(100, [108, 97])).toBe(97)
    expect(level(100, [100, 104])).toBe(100)
  })
  it('stays at its place when every row is further away', () => {
    expect(level(100, [130, 160])).toBe(100)
    expect(level(100, [])).toBe(100)
  })
})

describe('wall', () => {
  it('opens where lines cross', () => {
    expect(wall(280, 500, [])).toBe('M280 0V500')
    expect(wall(280, 500, [300, 100])).toBe('M280 0V88M280 112V288M280 312V500')
  })
  it('joins openings that touch and ignores what is out of view', () => {
    expect(wall(280, 500, [100, 110, -40, 600])).toBe('M280 0V88M280 122V500')
  })
})
