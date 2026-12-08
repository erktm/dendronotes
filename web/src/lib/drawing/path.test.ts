import { describe, expect, it } from 'vitest'
import type { Pt } from './geometry'
import { CURVE_STEPS, aimFrom, along, bowPoint, curveTrace, follow, moveSegment, nearestAlong, nearestPiece, orthogonal, tidy } from './path'

const rightAngled = (pts: readonly Pt[]) => pts.every((b, i) => i === 0 || b[0] === pts[i - 1]![0] || b[1] === pts[i - 1]![1])

describe('curves', () => {
  it('run through their points', () => {
    const pts: Pt[] = [[0, 0], [100, -60], [200, 0], [260, 80]]
    const t = curveTrace(pts)
    expect(t).toHaveLength(1 + (pts.length - 1) * CURVE_STEPS)
    for (let i = 0; i < pts.length; i++) {
      expect(t[i * CURVE_STEPS]![0]).toBeCloseTo(pts[i]![0])
      expect(t[i * CURVE_STEPS]![1]).toBeCloseTo(pts[i]![1])
    }
  })

  it('bow to the left of the way between two ends', () => {
    // Going right, left is up.
    expect(bowPoint([0, 0], [100, 0])).toEqual([50, -20])
    expect(bowPoint([0, 0], [0, 100])).toEqual([20, 50])
  })

  it('aim heads along their last stretch', () => {
    const t = curveTrace([[0, 0], [100, -60], [200, 0]])
    const aim = aimFrom(t, 14)
    expect(Math.hypot(aim[0], aim[1])).toBeGreaterThanOrEqual(14)
    expect(aim[1]).toBeLessThan(0)
    // Repeats are passed by on straight lines.
    expect(aimFrom([[0, 0], [0, 0], [10, 0]], 1e-6)).toEqual([10, 0])
  })
})

describe('right angles', () => {
  it('put corners between points that are not level', () => {
    expect(orthogonal([[0, 0], [100, 50]], true)).toEqual([[0, 0], [100, 0], [100, 50]])
    expect(orthogonal([[0, 0], [100, 50]], false)).toEqual([[0, 0], [0, 50], [100, 50]])
    // The last piece comes into the end the way it is set to.
    expect(orthogonal([[0, 0], [100, 50], [200, 0]], true, false)).toEqual([[0, 0], [100, 0], [100, 50], [200, 50], [200, 0]])
    expect(orthogonal([[0, 0], [100, 50], [200, 100]], true, true)).toEqual([[0, 0], [100, 0], [100, 100], [200, 100]])
    const r = orthogonal([[0, 0], [100, 50], [40, 120], [200, 120]], true)
    expect(rightAngled(r)).toBe(true)
    expect(r[0]).toEqual([0, 0])
    expect(r.at(-1)).toEqual([200, 120])
  })

  it('drop repeats and corners on a straight run', () => {
    expect(tidy([[0, 0], [0, 0], [50, 0], [100, 0], [100, 40]])).toEqual([[0, 0], [100, 0], [100, 40]])
  })

  it('move a piece across and keep the ends where they are', () => {
    const r: Pt[] = [[0, 0], [100, 0], [100, 200], [300, 200]]
    // The middle piece runs down; it moves sideways.
    expect(moveSegment(r, 1, 40)).toEqual([[0, 0], [140, 0], [140, 200], [300, 200]])
    // An end piece gets a stub, so the end stays.
    const first = moveSegment(r, 0, 30)
    expect(first[0]).toEqual([0, 0])
    expect(first[1]).toEqual([20, 0])
    expect(first[2]).toEqual([20, 30])
    expect(first.at(-1)).toEqual([300, 200])
    expect(rightAngled(first)).toBe(true)
    const last = moveSegment(r, 2, -50)
    expect(last.at(-1)).toEqual([300, 200])
    expect(rightAngled(last)).toBe(true)
    // A single piece makes a detour.
    const one = moveSegment([[0, 0], [300, 0]], 0, 60)
    expect(one[0]).toEqual([0, 0])
    expect(one.at(-1)).toEqual([300, 0])
    expect(one.some((p) => p[1] === 60)).toBe(true)
    expect(rightAngled(one)).toBe(true)
  })

  it('keep a corner level with an end that moves', () => {
    // The piece ran across: the corner goes up or down with the end.
    expect(follow([0, 0], [100, 0], [0, 30])).toEqual([100, 30])
    // It ran down: the corner goes sideways with it.
    expect(follow([0, 0], [0, 100], [25, 10])).toEqual([25, 100])
  })
})

describe('places on a line', () => {
  const pts: Pt[] = [[0, 0], [100, 0], [100, 100]]

  it('find the nearest piece and point', () => {
    expect(nearestPiece(pts, [90, 60]).index).toBe(1)
    const n = nearestAlong(pts, [50, -20])
    expect(n.point).toEqual([50, 0])
    expect(n.at).toBeCloseTo(0.25)
    expect(along(pts, n.at)).toEqual([50, 0])
  })

  it('go a share of the way along', () => {
    expect(along(pts, 0.5)).toEqual([100, 0])
    expect(along(pts, 0.75)).toEqual([100, 50])
    expect(along(pts, 1)).toEqual([100, 100])
  })
})
