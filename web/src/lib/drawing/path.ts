// The course of lines and arrows between their ends: curves through points,
// right-angled routes and the moves that reshape them. Pure geometry; the
// scene decides which points a line has (scene.ts route).

import { type Pt, dist, heading, round } from './geometry'

/** One cubic Bézier piece: from, two control points, to. */
export type Cubic = [Pt, Pt, Pt, Pt]

/**
 * The pieces of a smooth curve through points (Catmull-Rom as cubic
 * Béziers, the same curve as sketch.ts smooth).
 */
export function curvePieces(points: readonly Pt[]): Cubic[] {
  const out: Cubic[] = []
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]!
    const p1 = points[i]!
    const p2 = points[i + 1]!
    const p3 = points[Math.min(points.length - 1, i + 2)]!
    out.push([p1, [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6], p2])
  }
  return out
}

/** A point of a cubic piece at t (0 … 1). */
export function cubicAt([a, b, c, d]: Cubic, t: number): Pt {
  const u = 1 - t
  const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t] as const
  return [w[0] * a[0] + w[1] * b[0] + w[2] * c[0] + w[3] * d[0], w[0] * a[1] + w[1] * b[1] + w[2] * c[1] + w[3] * d[1]]
}

/** How many samples each piece of a curve gets in curveTrace. */
export const CURVE_STEPS = 16

/** A polyline close to the curve through points: CURVE_STEPS samples per piece. */
export function curveTrace(points: readonly Pt[]): Pt[] {
  if (points.length < 3) return [...points]
  const out: Pt[] = [points[0]!]
  for (const piece of curvePieces(points)) {
    for (let i = 1; i <= CURVE_STEPS; i++) out.push(cubicAt(piece, i / CURVE_STEPS))
  }
  return out
}

/**
 * The point a curve between two ends bows through when it has no points of
 * its own: a gentle arc to the left of the way from a to b.
 */
export function bowPoint(a: Pt, b: Pt): Pt {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const k = 0.2
  return [round((a[0] + b[0]) / 2 + dy * k), round((a[1] + b[1]) / 2 - dx * k)]
}

const same = (p: Pt, q: Pt) => p[0] === q[0] && p[1] === q[1]

/** Points without repeats and without corners that lie on a straight run. */
export function tidy(points: readonly Pt[]): Pt[] {
  const out: Pt[] = []
  for (const p of points) {
    if (out.length && same(out[out.length - 1]!, p)) continue
    while (out.length >= 2) {
      const a = out[out.length - 2]!
      const b = out[out.length - 1]!
      const straight = (a[0] === b[0] && b[0] === p[0]) || (a[1] === b[1] && b[1] === p[1])
      if (!straight) break
      out.pop()
    }
    out.push(p)
  }
  return out
}

/**
 * A right-angled route through points: where two points in a row are not
 * level, a corner goes between them. The way there first runs on the way the
 * piece before ran, then turns (the first piece leaves horizontally when
 * horizontal is set); the last piece comes into the end the way it is set to
 * (horizontally when endHorizontal is set).
 */
export function orthogonal(points: readonly Pt[], horizontal: boolean, endHorizontal?: boolean): Pt[] {
  const out: Pt[] = [points[0]!]
  let h = horizontal
  for (let i = 1; i < points.length; i++) {
    const p = out[out.length - 1]!
    const q = points[i]!
    if (p[0] === q[0]) h = false
    else if (p[1] === q[1]) h = true
    else {
      // Into the end, the turn comes first.
      if (i === points.length - 1 && endHorizontal !== undefined) h = !endHorizontal
      out.push(h ? [q[0], p[1]] : [p[0], q[1]])
      h = !h
    }
    out.push(q)
  }
  return tidy(out)
}

/**
 * Where a corner next to an end goes when that end moves from was to now:
 * along, so that the piece between them keeps running the way it ran.
 */
export function follow(was: Pt, corner: Pt, now: Pt): Pt {
  if (was[1] === corner[1]) return [corner[0], now[1]]
  if (was[0] === corner[0]) return [now[0], corner[1]]
  return corner
}

/** Whether the piece from a to b runs horizontally (else vertically). */
export const isLevel = (a: Pt, b: Pt) => Math.abs(b[1] - a[1]) <= Math.abs(b[0] - a[0])

/** How far a moved end piece of a right-angled route leaves its end before it turns. */
export const STUB = 20

/**
 * A right-angled route with its piece i (from route[i] to route[i + 1])
 * moved across by delta: up or down when it runs horizontally, sideways when
 * vertically. The ends stay where they are: an end piece that moves gets a
 * short stub from its end first.
 */
export function moveSegment(route: readonly Pt[], i: number, delta: number): Pt[] {
  const pts = route.map((p): Pt => [p[0], p[1]])
  const a = pts[i]!
  const b = pts[i + 1]!
  const level = isLevel(a, b)
  const axis = level ? 1 : 0
  const along = level ? 0 : 1
  const shift = (p: Pt): Pt => (axis === 1 ? [p[0], round(p[1] + delta)] : [round(p[0] + delta), p[1]])
  const dir = Math.sign(b[along] - a[along]) || 1
  const len = Math.abs(b[along] - a[along])
  const stub = Math.min(STUB, len / 3)
  const out: Pt[] = []
  for (let k = 0; k < pts.length; k++) {
    const p = pts[k]!
    if (k === i) {
      if (k === 0) {
        // The start stays: a stub along the piece, then across.
        const s: Pt = along === 0 ? [round(p[0] + dir * stub), p[1]] : [p[0], round(p[1] + dir * stub)]
        out.push(p, s, shift(s))
      } else out.push(shift(p))
    } else if (k === i + 1) {
      if (k === pts.length - 1) {
        const s: Pt = along === 0 ? [round(p[0] - dir * stub), p[1]] : [p[0], round(p[1] - dir * stub)]
        out.push(shift(s), s, p)
      } else out.push(shift(p))
    } else out.push(p)
  }
  return tidy(out)
}

/** The piece of a polyline nearest to p: its index (from points[i] to points[i + 1]) and the distance. */
export function nearestPiece(points: readonly Pt[], p: Pt): { index: number; distance: number } {
  let best = { index: 0, distance: Infinity }
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!
    const b = points[i + 1]!
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const len = dx * dx + dy * dy
    const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len))
    const d = dist(p, [a[0] + t * dx, a[1] + t * dy])
    if (d < best.distance) best = { index: i, distance: d }
  }
  return best
}

/**
 * The point of a polyline nearest to p, and how far along the polyline it
 * lies (a share of its length, 0 … 1).
 */
export function nearestAlong(points: readonly Pt[], p: Pt): { at: number; point: Pt } {
  let total = 0
  let best = { distance: Infinity, length: 0, point: points[0] ?? p }
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!
    const b = points[i + 1]!
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const len = Math.hypot(dx, dy)
    const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (len * len)))
    const q: Pt = [a[0] + t * dx, a[1] + t * dy]
    const d = dist(p, q)
    if (d < best.distance) best = { distance: d, length: total + t * len, point: q }
    total += len
  }
  return { at: total > 0 ? best.length / total : 0.5, point: best.point }
}

/**
 * The point a share t (0 … 1) of the way along a polyline, by length.
 */
export function along(points: readonly Pt[], t: number): Pt {
  let total = 0
  for (let i = 1; i < points.length; i++) total += dist(points[i - 1]!, points[i]!)
  let rest = total * t
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!
    const b = points[i]!
    const len = dist(a, b)
    if (rest <= len && len > 0) return [a[0] + ((b[0] - a[0]) * rest) / len, a[1] + ((b[1] - a[1]) * rest) / len]
    rest -= len
  }
  return points[points.length - 1] ?? [0, 0]
}

/**
 * The point to aim along at the start of a traced line: the first point at
 * least len away from its first point (the direction an arrowhead takes).
 */
export function aimFrom(trace: readonly Pt[], len: number): Pt {
  const tip = trace[0]!
  for (let i = 1; i < trace.length; i++) if (dist(tip, trace[i]!) >= len) return trace[i]!
  return trace[trace.length - 1] ?? tip
}

/** The direction a polyline runs at a share t of its length (degrees). */
export function directionAt(points: readonly Pt[], t: number): number {
  let total = 0
  for (let i = 1; i < points.length; i++) total += dist(points[i - 1]!, points[i]!)
  let rest = total * Math.min(Math.max(t, 0), 1)
  let last = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!
    const b = points[i]!
    const len = dist(a, b)
    if (len === 0) continue
    last = heading(a, b)
    if (rest <= len) return last
    rest -= len
  }
  return last
}
