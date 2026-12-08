// What the pointer is on in the editor: elements, the elements lines may
// stick to, and the handles of a selection.

import { type Box, type Pt, center, contains, dist, grow, inBox, insideOutline, outlineDist, polylineDist, round, turnPt } from './geometry'
import { CURVE_STEPS, cubicAt, curvePieces, curveTrace, isLevel, nearestPiece } from './path'
import { type Measure, frameTitle, labelAngle, lineLabelBox } from './render'
import {
  type BoxEl,
  type Element,
  type LinearEl,
  type Scene,
  bindBox,
  bounds,
  isBox,
  isFrame,
  isLinear,
  isShape,
  outlineOf,
  route,
  toUpright,
  trace,
} from './scene'

/** The topmost element at p; tol is the reach in scene units. Locked elements are passed by. */
export function hitTest(scene: Scene, p: Pt, tol: number, measure: Measure): Element | null {
  return hitAll(scene, p, tol, measure)[0] ?? null
}

/** Every element at p, the topmost first (locked ones only with locked). */
export function hitAll(scene: Scene, p: Pt, tol: number, measure: Measure, locked = false): Element[] {
  const out: Element[] = []
  for (let i = scene.elements.length - 1; i >= 0; i--) {
    const el = scene.elements[i]!
    if ((locked || !el.locked) && hits(el, scene, p, tol + el.width / 2, measure)) out.push(el)
  }
  return out
}

/** Whether p lies on the label of a line (turned with it). */
export function onLineLabel(el: LinearEl, scene: Scene, measure: Measure, p: Pt): boolean {
  const box = lineLabelBox(el, scene, measure)
  return box !== null && inBox(turnPt(p, center(box), -labelAngle(el)), box)
}

function hits(el: Element, scene: Scene, at: Pt, tol: number, measure: Measure): boolean {
  // A turned element is hit where it lies upright.
  const p = toUpright(el, at)
  if (isFrame(el)) {
    // At its outline and title only, so what lies in it stays reachable and a marquee starts inside.
    const title = frameTitle(el, measure)
    return outlineDist(p, el, 'rect') <= tol || (title !== null && inBox(p, grow(title.box, tol)))
  }
  if (isShape(el)) {
    // Empty shapes are picked at their outline, so what lies inside stays reachable.
    if (el.fill !== 'none' || el.text.trim() !== '') return insideOutline(p, grow(el, tol), outlineOf(el))
    return outlineDist(p, el, outlineOf(el)) <= tol
  }
  // An icon is picked where it is drawn, so that what lies close to it stays reachable.
  if (isBox(el)) return inBox(p, grow(bindBox(el), tol))
  if (isLinear(el)) return polylineDist(p, trace(el, scene)) <= tol || onLineLabel(el, scene, measure, p)
  return polylineDist(p, el.points) <= tol
}

/** The topmost shape p lies inside of (also empty ones). */
export function shapeAt(scene: Scene, p: Pt): Element | null {
  for (let i = scene.elements.length - 1; i >= 0; i--) {
    const el = scene.elements[i]!
    if (isShape(el) && !el.locked && insideOutline(toUpright(el, p), el, outlineOf(el))) return el
  }
  return null
}

/** The element a line end at p sticks to, if any. */
export function bindTargetAt(scene: Scene, p: Pt, tol: number, exclude: ReadonlySet<string>): BoxEl | null {
  for (let i = scene.elements.length - 1; i >= 0; i--) {
    const el = scene.elements[i]!
    if (!isBox(el) || exclude.has(el.id)) continue
    // A frame only at its outline: inside, ends stick to what lies in it.
    if (isFrame(el)) {
      if (outlineDist(p, el, 'rect') <= tol) return el
      continue
    }
    if (insideOutline(toUpright(el, p), grow(bindBox(el), tol), outlineOf(el))) return el
  }
  return null
}

/** The ids of the elements completely inside box. */
export function elementsIn(scene: Scene, box: Box): string[] {
  return scene.elements.filter((e) => contains(box, bounds(e, scene))).map((e) => e.id)
}

export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'
export const CORNERS: readonly Handle[] = ['nw', 'ne', 'se', 'sw']
export const ALL_HANDLES: readonly Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

/** Where a handle sits on a box. */
export function handlePoint(b: Box, h: Handle): Pt {
  const x = h.includes('w') ? b.x : h.includes('e') ? b.x + b.w : b.x + b.w / 2
  const y = h.includes('n') ? b.y : h.includes('s') ? b.y + b.h : b.y + b.h / 2
  return [x, y]
}

/**
 * The box after dragging one of its handles to p; the opposite side stays.
 * With keepRatio (Shift, or a corner of several elements) the proportions stay.
 */
export function resizeBox(b: Box, h: Handle, p: Pt, keepRatio: boolean, min = 4): Box {
  let x0 = b.x
  let y0 = b.y
  let x1 = b.x + b.w
  let y1 = b.y + b.h
  if (h.includes('w')) x0 = Math.min(p[0], x1 - min)
  if (h.includes('e')) x1 = Math.max(p[0], x0 + min)
  if (h.includes('n')) y0 = Math.min(p[1], y1 - min)
  if (h.includes('s')) y1 = Math.max(p[1], y0 + min)
  if (keepRatio && b.w > 0 && b.h > 0) {
    const ratio = b.w / b.h
    const corner = h.length === 2
    let w = x1 - x0
    let hh = y1 - y0
    if (corner) {
      if (w / hh > ratio) hh = w / ratio
      else w = hh * ratio
    } else if (h === 'e' || h === 'w') {
      hh = w / ratio
    } else {
      w = hh * ratio
    }
    if (h.includes('w')) x0 = x1 - w
    else if (h.includes('e') || !corner) x1 = h === 'n' || h === 's' ? b.x + b.w / 2 + w / 2 : x0 + w
    if (h === 'n' || h === 's') x0 = b.x + b.w / 2 - w / 2
    if (h.includes('n')) y0 = y1 - hh
    else if (h.includes('s') || !corner) y1 = h === 'e' || h === 'w' ? b.y + b.h / 2 + hh / 2 : y0 + hh
    if (h === 'e' || h === 'w') y0 = b.y + b.h / 2 - hh / 2
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

// ---------------------------------------------------------------------------
// The handles of a selected line

/**
 * A handle of a line: an end; a point it runs through (implicit: the bow of
 * a curve without points of its own); a place between two points where a
 * new one goes (at index); a piece of right angles, moved across.
 */
export type LineHandle =
  | { kind: 'end'; which: 0 | 1; p: Pt }
  | { kind: 'point'; index: number; p: Pt; implicit: boolean }
  | { kind: 'add'; index: number; p: Pt }
  | { kind: 'segment'; index: number; p: Pt; level: boolean }

/**
 * The handles of a line. Its points are those of its route (a curve's bow
 * among them); pieces shorter than minPiece get no handle in their middle.
 */
export function lineHandles(el: LinearEl, scene: Scene, minPiece: number): LineHandle[] {
  const r = route(el, scene)
  const out: LineHandle[] = [
    { kind: 'end', which: 0, p: r[0]! },
    { kind: 'end', which: 1, p: r[r.length - 1]! },
  ]
  if (el.path === 'elbow') {
    for (let i = 0; i < r.length - 1; i++) {
      const a = r[i]!
      const b = r[i + 1]!
      if (dist(a, b) < minPiece) continue
      out.push({ kind: 'segment', index: i, p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], level: isLevel(a, b) })
    }
    return out
  }
  const implicit = el.points.length === 2
  for (let i = 1; i < r.length - 1; i++) out.push({ kind: 'point', index: i, p: r[i]!, implicit })
  const pieces = el.path === 'curved' ? curvePieces(r) : null
  for (let i = 0; i < r.length - 1; i++) {
    const a = r[i]!
    const b = r[i + 1]!
    if (dist(a, b) < minPiece) continue
    out.push({ kind: 'add', index: i + 1, p: pieces ? cubicAt(pieces[i]!, 0.5) : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] })
  }
  return out
}

/** The handle of a line nearest to p within reach. */
export function lineHandleAt(handles: readonly LineHandle[], p: Pt, reach: number): LineHandle | null {
  let best: LineHandle | null = null
  let bestDist = reach
  for (const h of handles) {
    const d = dist(p, h.p)
    if (d <= bestDist) {
      best = h
      bestDist = d
    }
  }
  return best
}

/**
 * What dragging a line at p (not at a handle) takes hold of, so that it
 * bends there: a piece of right angles; a point of the line within reach;
 * the bow of a curve without points of its own; else a new point at p.
 */
export function bendAt(el: LinearEl, scene: Scene, p: Pt, reach: number): LineHandle {
  const r = route(el, scene)
  if (el.path === 'elbow') {
    const i = nearestPiece(r, p).index
    return { kind: 'segment', index: i, p, level: isLevel(r[i]!, r[i + 1]!) }
  }
  const near = lineHandleAt(lineHandles(el, scene, Infinity).filter((h) => h.kind === 'point'), p, reach)
  if (near) return near
  if (el.path === 'curved' && el.points.length === 2) return { kind: 'point', index: 1, p: r[1]!, implicit: true }
  const piece = el.path === 'curved' ? Math.floor(nearestPiece(curveTrace(r), p).index / CURVE_STEPS) : nearestPiece(r, p).index
  return { kind: 'add', index: Math.min(piece, r.length - 2) + 1, p: [round(p[0]), round(p[1])] }
}
