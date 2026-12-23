// The scene of a drawing: what the editor changes and what a file keeps in
// its <metadata>. Elements are immutable – every operation returns a new
// scene – so the editor can keep earlier scenes for undo, and rendering can
// reuse what did not change.
//
// A scene read from a file is untrusted: sanitizeScene keeps only known
// fields with values in range, colors from the slots and pictures as
// data:image URLs.
//
// Groups, locks and frames are fields of the elements themselves, so the
// list of elements stays flat and its order is the stacking order: groups
// (innermost first) name the groups an element belongs to, locked keeps it
// from being picked, and frame names the frame it lies in. A frame always
// lies below everything in it (orderFrames).

import { type Color, type Fill, isColor } from './colors'
import { builtinIcon, iconBounds } from './icons'
import { bowPoint, curveTrace, follow, orthogonal } from './path'
import {
  type Box,
  type Outline,
  type Pt,
  boxOf,
  center,
  contains,
  facingSide,
  inBox,
  normAngle,
  outlinePoint,
  round,
  sidePoint,
  turnPt,
  turnedBox,
  union,
} from './geometry'

export const SHAPE_TYPES = ['rect', 'ellipse', 'diamond', 'triangle', 'hexagon', 'parallelogram', 'cylinder', 'star', 'cloud'] as const
export type ShapeType = (typeof SHAPE_TYPES)[number]
/** Shapes that can be turned over: a triangle's tip down, a parallelogram leaning left. */
export const FLIPPABLE: ReadonlySet<ShapeType> = new Set(['triangle', 'parallelogram'])
export type LinearType = 'line' | 'arrow'
export type ElementType = ShapeType | LinearType | 'pen' | 'text' | 'image' | 'icon' | 'frame'
export type FontFamily = 'sans' | 'serif' | 'mono'
export type Align = 'left' | 'center' | 'right'
export type Dash = 'solid' | 'dashed' | 'dotted'
export type Head = 'none' | 'arrow' | 'triangle' | 'dot'

export const STROKE_WIDTHS = [1, 2, 4] as const
export const FONT_SIZES = [14, 20, 28, 40] as const
export const FONTS: readonly FontFamily[] = ['sans', 'serif', 'mono']
export const HEADS: readonly Head[] = ['none', 'arrow', 'triangle', 'dot']
/** How a line runs through its points: straight pieces, a smooth curve, or right angles. */
export type LinePath = 'straight' | 'curved' | 'elbow'
export const LINE_PATHS: readonly LinePath[] = ['straight', 'curved', 'elbow']

interface Common {
  id: string
  /** Lines, outlines and text. */
  stroke: Color
  width: number
  dash: Dash
  /** Makes the sketchy strokes of this element repeatable. */
  seed: number
  /** The groups it belongs to, the innermost first: a group is picked, moved and resized as one. */
  groups?: string[]
  /** Clicks, the marquee and select all pass it by until it is unlocked. */
  locked?: boolean
  /** The frame it lies in: it moves along with that frame. */
  frame?: string
}

export interface TextStyle {
  text: string
  font: FontFamily
  size: number
  align: Align
}

/** Shapes, text and pictures can be turned around their middle. */
interface Turnable {
  /** Degrees clockwise (0 … 360); without, upright. */
  angle?: number
}

export interface ShapeEl extends Common, Box, TextStyle, Turnable {
  type: ShapeType
  /** Where its text sits from top to bottom; without, in the middle. */
  valign?: 'top' | 'bottom'
  fill: Fill
  rounded: boolean
  /** Triangles and parallelograms only (FLIPPABLE). */
  flip: boolean
}

/** Free text; w and h are the measured size of its lines. */
export interface TextEl extends Common, Box, TextStyle, Turnable {
  type: 'text'
}

export interface ImageEl extends Common, Box, Turnable {
  type: 'image'
  /** Key into Scene.files. */
  file: string
  /**
   * The picture is drawn in one dark color (an icon the library found so):
   * only its shape is used, filled with the stroke color, so it follows light
   * and dark like the rest of the drawing.
   */
  mono: boolean
}

/** A built-in icon (lib/drawing/icons.ts), drawn in the stroke color. */
export interface IconEl extends Common, Box, Turnable {
  type: 'icon'
  /** Name of the built-in icon. */
  icon: string
}

/**
 * An end of a line that sticks to an element. With `at` it sticks to one spot
 * of the outline (the direction of that point of the element's box, both
 * coordinates from 0 to 1); without, it moves round to face the other end.
 */
export interface Binding {
  id: string
  at?: Pt
}

export interface LabelPlace {
  at: number
  off: Pt
  /** Degrees clockwise around its middle; without, level. */
  angle?: number
}

export interface LinearEl extends Common, TextStyle {
  type: LinearType
  /**
   * Start, the points the line runs through, end (at least start and end).
   * A curve without points of its own bows gently; right angles without
   * points of their own are routed between the ends, with points they are
   * the corners.
   */
  points: Pt[]
  path: LinePath
  /**
   * Where the label sits: a share of the way along the line (0 … 1), and
   * moved off it by off. Without, in the middle on the line.
   */
  label?: LabelPlace
  start: Binding | null
  end: Binding | null
  startHead: Head
  endHead: Head
}

export interface PenEl extends Common {
  type: 'pen'
  points: Pt[]
}

/**
 * A container with a title along its top (a cluster, a network): what lies
 * in it (frame names it) moves along with it.
 */
export interface FrameEl extends Common, Box, TextStyle {
  type: 'frame'
  fill: Fill
  rounded: boolean
}

export type BoxEl = ShapeEl | TextEl | ImageEl | IconEl | FrameEl
export type Element = BoxEl | LinearEl | PenEl

/** A picture used by image elements (a data:image URL and its size). */
export interface FileData {
  src: string
  w: number
  h: number
}

export interface Scene {
  version: 1
  elements: Element[]
  files: Record<string, FileData>
  sketchy: boolean
}

export function emptyScene(): Scene {
  return { version: 1, elements: [], files: {}, sketchy: false }
}

// ---------------------------------------------------------------------------
// Kinds

const shapeTypes: ReadonlySet<string> = new Set(SHAPE_TYPES)
export const isShapeType = (t: string): t is ShapeType => shapeTypes.has(t)
export const isShape = (e: Element): e is ShapeEl => isShapeType(e.type)
export const isLinear = (e: Element): e is LinearEl => e.type === 'line' || e.type === 'arrow'
export const isFrame = (e: Element): e is FrameEl => e.type === 'frame'
export const isBox = (e: Element): e is BoxEl => isShape(e) || e.type === 'text' || e.type === 'image' || e.type === 'icon' || isFrame(e)
/** Elements that can be turned: everything with a box but frames. */
export const isTurnable = (e: Element): e is ShapeEl | TextEl | ImageEl | IconEl => isBox(e) && !isFrame(e)
/** How far an element is turned (degrees clockwise). */
export const angleOf = (e: Element): number => (isTurnable(e) ? (e.angle ?? 0) : 0)
/** p in the frame of an element as if it were upright (around its middle). */
export const toUpright = (e: Element, p: Pt): Pt => (isBox(e) ? turnPt(p, center(e), -angleOf(e)) : p)
/** A point of an upright element where it lies now that it is turned. */
export const toTurned = (e: Element, p: Pt): Pt => (isBox(e) ? turnPt(p, center(e), angleOf(e)) : p)

/** Elements with a label, text or title. */
export const hasText = (e: Element): e is ShapeEl | TextEl | LinearEl | FrameEl => isShape(e) || e.type === 'text' || isLinear(e) || isFrame(e)

/** Where an icon is drawn in its box: its lines fill it, keeping their proportions. */
export function iconFit(el: IconEl): { scale: number; x: number; y: number; area: Box } | null {
  const icon = builtinIcon(el.icon)
  if (!icon) return null
  const g = iconBounds(icon)
  const pad = el.width / 2
  const w = Math.max(el.w - 2 * pad, 1)
  const h = Math.max(el.h - 2 * pad, 1)
  const scale = Math.max(Math.min(w / g.w, h / g.h), 0.01)
  const left = el.x + pad + (w - g.w * scale) / 2
  const top = el.y + pad + (h - g.h * scale) / 2
  return {
    scale,
    x: left - g.x * scale,
    y: top - g.y * scale,
    area: { x: left - pad, y: top - pad, w: g.w * scale + 2 * pad, h: g.h * scale + 2 * pad },
  }
}

/** The box a line end sticks to and the pointer picks: what is drawn of an icon, the box of anything else. */
export function bindBox(e: BoxEl): Box {
  if (e.type === 'icon') return iconFit(e)?.area ?? e
  return { x: e.x, y: e.y, w: e.w, h: e.h }
}

/** The outline lines stick to. */
export function outlineOf(e: BoxEl): Outline {
  if (!isShape(e)) return 'rect'
  if (e.type === 'triangle') return e.flip ? 'triangle-down' : 'triangle'
  if (e.type === 'parallelogram') return e.flip ? 'parallelogram-flip' : 'parallelogram'
  return e.type
}

export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return Array.from(bytes, (b) => (b % 36).toString(36)).join('')
}

export function newSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]! % 2 ** 31
}

// ---------------------------------------------------------------------------
// Lines between elements

/** How far a bound end stays from the outline. */
export const BIND_GAP = 6

/**
 * Whether an end of a right-angled line leaves the way it sits next to its
 * element: beside it horizontally, above or below it vertically (free ends
 * the way toward the next point is longer).
 */
function leavesHorizontally(scene: Scene, bind: Binding | null, p: Pt, next: Pt): boolean {
  const target = bind && find(scene, bind.id)
  if (target && isBox(target)) {
    const b = turnedBox(bindBox(target), angleOf(target), center(target))
    if (p[0] <= b.x || p[0] >= b.x + b.w) return true
    if (p[1] <= b.y || p[1] >= b.y + b.h) return false
  }
  return Math.abs(next[0] - p[0]) >= Math.abs(next[1] - p[1])
}

/**
 * The points a line is drawn through: its own, a curve's bow, or the corners
 * of right angles.
 */
export function route(el: LinearEl, scene: Scene): Pt[] {
  const pts = el.points
  const a = pts[0]!
  const b = pts[pts.length - 1]!
  if (el.path === 'straight') return pts
  if (el.path === 'curved') return pts.length === 2 ? [a, bowPoint(a, b), b] : pts
  const h0 = leavesHorizontally(scene, el.start, a, pts[1]!)
  const h1 = leavesHorizontally(scene, el.end, b, pts[pts.length - 2]!)
  if (pts.length > 2) return orthogonal(pts, h0, h1)
  if (h0 && h1) {
    const mx = round((a[0] + b[0]) / 2)
    return dedupe([a, [mx, a[1]], [mx, b[1]], b])
  }
  if (!h0 && !h1) {
    const my = round((a[1] + b[1]) / 2)
    return dedupe([a, [a[0], my], [b[0], my], b])
  }
  return dedupe(h0 ? [a, [b[0], a[1]], b] : [a, [a[0], b[1]], b])
}

/** The course of a line as a polyline: its route, a curve followed closely. */
export function trace(el: LinearEl, scene: Scene): Pt[] {
  const r = route(el, scene)
  return el.path === 'curved' ? curveTrace(r) : r
}

function dedupe(points: Pt[]): Pt[] {
  return points.filter((p, i) => i === 0 || p[0] !== points[i - 1]![0] || p[1] !== points[i - 1]![1])
}

/** The point of target's box an end stuck to it aims from: its spot, or the middle (target as if upright). */
function uprightAnchor(target: BoxEl, at?: Pt): Pt {
  const b = bindBox(target)
  return at ? [b.x + at[0] * b.w, b.y + at[1] * b.h] : center(b)
}

/** The point of target's box an end stuck to it aims from: its spot (turned with it), or the middle. */
export function anchorOf(target: BoxEl, at?: Pt): Pt {
  return toTurned(target, uprightAnchor(target, at))
}

/**
 * Where an end bound to target goes: at its spot of the outline (at), or
 * where the outline faces the point the line comes from. A turned element
 * is worked out upright, and the point turned with it.
 */
export function endPoint(target: BoxEl, toward: Pt, elbow: boolean, at?: Pt): Pt {
  const b = bindBox(target)
  const from = toUpright(target, toward)
  let p: Pt
  if (at && elbow) {
    // The nearest side, at the spot's place along it.
    const [ax, ay] = uprightAnchor(target, at)
    const near = Math.min(at[0], 1 - at[0], at[1], 1 - at[1])
    if (near === at[0]) p = [b.x - BIND_GAP, ay]
    else if (near === 1 - at[0]) p = [b.x + b.w + BIND_GAP, ay]
    else if (near === at[1]) p = [ax, b.y - BIND_GAP]
    else p = [ax, b.y + b.h + BIND_GAP]
  } else if (at) {
    p = outlinePoint(b, outlineOf(target), uprightAnchor(target, at), BIND_GAP)
  } else {
    p = elbow ? sidePoint(b, facingSide(b, from), BIND_GAP) : outlinePoint(b, outlineOf(target), from, BIND_GAP)
  }
  p = toTurned(target, p)
  return [round(p[0]), round(p[1])]
}

/** How an end dropped at p sticks to target: to that spot, or, near the middle, to the side facing the other end. */
export function bindingAt(target: BoxEl, at: Pt): Binding {
  const b = bindBox(target)
  const p = toUpright(target, at)
  const fx = (p[0] - b.x) / Math.max(b.w, 1e-9)
  const fy = (p[1] - b.y) / Math.max(b.h, 1e-9)
  if (Math.abs(fx - 0.5) < 0.2 && Math.abs(fy - 0.5) < 0.2) return { id: target.id }
  const clamp = (v: number) => Math.round(Math.min(Math.max(v, 0), 1) * 1000) / 1000
  return { id: target.id, at: [clamp(fx), clamp(fy)] }
}

/** Moves the bound ends of a line to their elements. */
export function attach(el: LinearEl, scene: Scene): LinearEl {
  const startEl = el.start && find(scene, el.start.id)
  const endEl = el.end && find(scene, el.end.id)
  const s = startEl && isBox(startEl) ? startEl : null
  const t = endEl && isBox(endEl) ? endEl : null
  if (!s && !t) return el.start || el.end ? { ...el, start: null, end: null } : el
  const pts = el.points
  const n = pts.length
  const elbow = el.path === 'elbow'
  let a = pts[0]!
  let b = pts[n - 1]!
  // Each end aims at the point next to it; without points between, at the
  // other element's spot or middle, or at the other free end.
  const aimA: Pt = n > 2 ? pts[1]! : t ? anchorOf(t, el.end?.at) : b
  const aimB: Pt = n > 2 ? pts[n - 2]! : s ? anchorOf(s, el.start?.at) : a
  if (s) a = endPoint(s, aimA, elbow, el.start?.at)
  if (t) b = endPoint(t, aimB, elbow, el.end?.at)
  const same = (p: Pt, q: Pt) => p[0] === q[0] && p[1] === q[1]
  const start = s ? el.start : null
  const end = t ? el.end : null
  if (same(a, pts[0]!) && same(b, pts[n - 1]!) && start === el.start && end === el.end) return el
  const points = [...pts]
  points[0] = a
  points[n - 1] = b
  if (elbow && n > 2) {
    // The corners next to the ends move along, so the pieces stay level.
    points[1] = follow(pts[0]!, points[1]!, a)
    points[n - 2] = follow(pts[n - 1]!, points[n - 2]!, b)
  }
  return { ...el, points, start, end }
}

/** Reattaches every line bound to one of ids (all lines without ids). */
export function reattach(scene: Scene, ids?: ReadonlySet<string>): Scene {
  let changed = false
  const elements = scene.elements.map((e) => {
    if (!isLinear(e) || !(e.start || e.end)) return e
    if (ids && !(e.start && ids.has(e.start.id)) && !(e.end && ids.has(e.end.id)) && !ids.has(e.id)) return e
    const next = attach(e, scene)
    if (next !== e) changed = true
    return next
  })
  return changed ? { ...scene, elements } : scene
}

// ---------------------------------------------------------------------------
// Queries

export function find(scene: Scene, id: string): Element | undefined {
  return scene.elements.find((e) => e.id === id)
}

/** The bounding box of an element as drawn (without the stroke width); around a turned one, upright. */
export function bounds(el: Element, scene: Scene): Box {
  if (isBox(el)) return turnedBox({ x: el.x, y: el.y, w: el.w, h: el.h }, angleOf(el))
  if (isLinear(el)) return boxOf(trace(el, scene))
  return boxOf(el.points)
}

export function sceneBounds(scene: Scene, ids?: ReadonlySet<string>): Box | null {
  return union(scene.elements.filter((e) => !ids || ids.has(e.id)).map((e) => bounds(e, scene)))
}

// ---------------------------------------------------------------------------
// Operations

export function add(scene: Scene, ...els: Element[]): Scene {
  return reattach({ ...scene, elements: [...scene.elements, ...els] }, new Set(els.map((e) => e.id)))
}

/** Replaces elements by id and moves the lines bound to them along. */
export function replace(scene: Scene, ...els: Element[]): Scene {
  const byId = new Map(els.map((e) => [e.id, e]))
  const elements = scene.elements.map((e) => byId.get(e.id) ?? e)
  return reattach({ ...scene, elements }, new Set(byId.keys()))
}

export function update<E extends Element>(scene: Scene, el: E, patch: Partial<E>): Scene {
  return replace(scene, { ...el, ...patch })
}

function translate(el: Element, dx: number, dy: number): Element {
  if (isBox(el)) return { ...el, x: round(el.x + dx), y: round(el.y + dy) }
  return { ...el, points: el.points.map(([x, y]): Pt => [round(x + dx), round(y + dy)]) }
}

/**
 * Moves elements, and what lies in the frames among them. Lines stay bound:
 * an end stuck to an element that stays keeps to it while the rest of the
 * line moves, and lines bound to moved elements follow them.
 */
export function move(scene: Scene, ids: ReadonlySet<string>, dx: number, dy: number): Scene {
  const all = withContents(scene, ids)
  const elements = scene.elements.map((e) => (all.has(e.id) ? translate(e, dx, dy) : e))
  return reattach({ ...scene, elements }, all)
}

/**
 * Removes elements; lines bound to them keep their place but come loose,
 * what lay in a removed frame stays where it is (in the frame around that
 * one, if any), and groups left with a single element end.
 */
export function remove(scene: Scene, ids: ReadonlySet<string>): Scene {
  const byId = new Map(scene.elements.map((e) => [e.id, e]))
  const outerFrame = (f: string | undefined): string | undefined => {
    for (let i = 0; f && ids.has(f) && i < scene.elements.length; i++) f = byId.get(f)?.frame
    return f && !ids.has(f) ? f : undefined
  }
  const kept = scene.elements
    .filter((e) => !ids.has(e.id))
    .map((e) => {
      let next = e.frame && ids.has(e.frame) ? withFrame(e, outerFrame(e.frame)) : e
      if (isLinear(next)) {
        const start = next.start && ids.has(next.start.id) ? null : next.start
        const end = next.end && ids.has(next.end.id) ? null : next.end
        if (start !== next.start || end !== next.end) next = { ...next, start, end }
      }
      return next
    })
  return { ...scene, elements: pruneGroups(kept) }
}

/**
 * Copies of elements with new ids, moved by offset; bindings, frames and
 * groups among them are kept (as new groups). A group only partly copied
 * (the one a copy is made within) takes the copies in too; scene tells which
 * groups are whole.
 */
export function copies(els: readonly Element[], offset: number, scene?: Scene): Element[] {
  const ids = new Map(els.map((e) => [e.id, newId()]))
  const groups = new Map<string, string>()
  for (const g of new Set(els.flatMap((e) => e.groups ?? []))) {
    const copied = els.filter((e) => e.groups?.includes(g)).length
    const all = scene ? scene.elements.filter((e) => e.groups?.includes(g)).length : 0
    groups.set(g, copied >= all ? newId() : g)
  }
  return els.map((e) => {
    let c = translate({ ...e, id: ids.get(e.id)!, seed: newSeed() }, offset, offset)
    if (isLinear(c)) {
      const remap = (b: Binding | null): Binding | null => (b && ids.has(b.id) ? { ...b, id: ids.get(b.id)! } : null)
      c = { ...c, start: remap(c.start), end: remap(c.end) }
    }
    if (c.groups) c = { ...c, groups: c.groups.map((g) => groups.get(g)!) }
    if (c.frame) c = withFrame(c, ids.get(c.frame))
    return c
  })
}

export type Order = 'front' | 'back' | 'forward' | 'backward'

/** Changes the stacking order of elements, with what lies in the frames among them (later is in front). */
export function reorder(scene: Scene, picked: ReadonlySet<string>, order: Order): Scene {
  const ids = withContents(scene, picked)
  const els = [...scene.elements]
  const chosen = els.filter((e) => ids.has(e.id))
  const rest = els.filter((e) => !ids.has(e.id))
  if (order === 'front') return orderFrames({ ...scene, elements: [...rest, ...chosen] })
  if (order === 'back') return orderFrames({ ...scene, elements: [...chosen, ...rest] })
  if (order === 'forward') {
    for (let i = els.length - 2; i >= 0; i--) {
      if (ids.has(els[i]!.id) && !ids.has(els[i + 1]!.id)) [els[i], els[i + 1]] = [els[i + 1]!, els[i]!]
    }
  } else {
    for (let i = 1; i < els.length; i++) {
      if (ids.has(els[i]!.id) && !ids.has(els[i - 1]!.id)) [els[i], els[i - 1]] = [els[i - 1]!, els[i]!]
    }
  }
  return orderFrames({ ...scene, elements: els })
}

/**
 * Fits an element into a new box (shapes, text and pictures take it; lines
 * scale). A turned element keeps its angle: its middle goes along, and each
 * of its sides stretches as far as the box does in that direction.
 */
export function fit(el: Element, from: Box, to: Box): Element {
  const sx = from.w > 0 ? to.w / from.w : 1
  const sy = from.h > 0 ? to.h / from.h : 1
  const map = ([x, y]: Pt): Pt => [round(to.x + (x - from.x) * sx), round(to.y + (y - from.y) * sy)]
  const a = (angleOf(el) * Math.PI) / 180
  if (isBox(el) && a) {
    const [cx, cy] = center(el)
    const w = round(Math.max(1, el.w * Math.hypot(sx * Math.cos(a), sy * Math.sin(a))))
    const h = round(Math.max(1, el.h * Math.hypot(sx * Math.sin(a), sy * Math.cos(a))))
    const mx = to.x + (cx - from.x) * sx
    const my = to.y + (cy - from.y) * sy
    return { ...el, x: round(mx - w / 2), y: round(my - h / 2), w, h }
  }
  if (isBox(el)) {
    const [x, y] = map([el.x, el.y])
    return { ...el, x, y, w: round(Math.max(1, el.w * sx)), h: round(Math.max(1, el.h * sy)) }
  }
  return { ...el, points: el.points.map(map) }
}

// ---------------------------------------------------------------------------
// Turning

/** The element turned to deg (around its middle). */
export function withAngle<E extends ShapeEl | TextEl | ImageEl | IconEl>(e: E, deg: number): E {
  const angle = normAngle(deg)
  const { angle: _, ...rest } = e
  return (angle ? { ...rest, angle } : rest) as E
}

/** A line's label turned to deg (around its middle). */
function labelTurned(label: LabelPlace, deg: number): LabelPlace {
  const angle = normAngle(deg)
  const { angle: _, ...rest } = label
  return angle ? { ...rest, angle } : rest
}

const LABEL_MIDDLE: LabelPlace = { at: 0.5, off: [0, 0] }

/**
 * Turns elements by deg around pivot: shapes, text and pictures go round it
 * and turn as much themselves, lines and strokes point by point (a line's
 * label along). Frames stay upright. Lines stay bound to their elements.
 */
export function turn(scene: Scene, ids: ReadonlySet<string>, pivot: Pt, deg: number): Scene {
  if (!deg) return scene
  // Rounded, and never -0 (which a file would keep as 0 anyway).
  const t = (p: Pt, c: Pt = pivot): Pt => {
    const q = turnPt(p, c, deg)
    return [round(q[0]) + 0, round(q[1]) + 0]
  }
  const elements = scene.elements.map((e): Element => {
    if (!ids.has(e.id) || isFrame(e)) return e
    if (isTurnable(e)) {
      const [cx, cy] = turnPt(center(e), pivot, deg)
      return withAngle({ ...e, x: round(cx - e.w / 2), y: round(cy - e.h / 2) }, angleOf(e) + deg)
    }
    if (isLinear(e)) {
      const points = e.points.map((p) => t(p))
      if (e.text.trim() === '') return { ...e, points }
      // The label keeps its place by the line, turned with everything else.
      const label = e.label ?? LABEL_MIDDLE
      return { ...e, points, label: labelTurned({ ...label, off: t(label.off, [0, 0]) }, (label.angle ?? 0) + deg) }
    }
    return isBox(e) ? e : { ...e, points: e.points.map((p) => t(p)) }
  })
  return reattach({ ...scene, elements }, ids)
}

/**
 * Turns elements to deg (or by what deg makes of the angle each has now),
 * each around its own middle; a line's label (with text) turns instead of
 * the line.
 */
export function setAngle(scene: Scene, ids: ReadonlySet<string>, deg: number | ((now: number) => number)): Scene {
  const to = (now: number) => normAngle(typeof deg === 'number' ? deg : deg(now))
  const changed = scene.elements.flatMap((e): Element[] => {
    if (!ids.has(e.id)) return []
    if (isTurnable(e)) return angleOf(e) === to(angleOf(e)) ? [] : [withAngle(e, to(angleOf(e)))]
    if (isLinear(e) && e.text.trim() !== '') {
      const label = e.label ?? LABEL_MIDDLE
      return (label.angle ?? 0) === to(label.angle ?? 0) ? [] : [{ ...e, label: labelTurned(label, to(label.angle ?? 0)) }]
    }
    return []
  })
  return changed.length ? replace(scene, ...changed) : scene
}

/** Drops pictures no element uses any more. */
export function pruneFiles(scene: Scene): Scene {
  const used = new Set(scene.elements.flatMap((e) => (e.type === 'image' ? [e.file] : [])))
  const keys = Object.keys(scene.files)
  if (keys.every((k) => used.has(k))) return scene
  return { ...scene, files: Object.fromEntries(keys.filter((k) => used.has(k)).map((k) => [k, scene.files[k]!])) }
}

// ---------------------------------------------------------------------------
// Frames

/** The element in another frame (or in none). */
function withFrame<E extends Element>(e: E, frame: string | undefined): E {
  if (e.frame === frame) return e
  const { frame: _, ...rest } = e
  return (frame ? { ...rest, frame } : rest) as E
}

/** ids and everything that lies in the frames among them, also in frames within frames. */
export function withContents(scene: Scene, ids: Iterable<string>): Set<string> {
  const out = new Set(ids)
  const inside = new Map<string, string[]>()
  for (const e of scene.elements) if (e.frame) inside.set(e.frame, [...(inside.get(e.frame) ?? []), e.id])
  const todo = [...out]
  while (todo.length) {
    for (const m of inside.get(todo.pop()!) ?? []) {
      if (!out.has(m)) {
        out.add(m)
        todo.push(m)
      }
    }
  }
  return out
}

/** The ids that do not lie in a frame among ids (directly or deeper): what moves by itself. */
export function outermost(scene: Scene, ids: ReadonlySet<string>): string[] {
  const byId = new Map(scene.elements.map((e) => [e.id, e]))
  return [...ids].filter((id) => {
    let f = byId.get(id)?.frame
    for (let i = 0; f && i < scene.elements.length; i++) {
      if (ids.has(f)) return false
      f = byId.get(f)?.frame
    }
    return true
  })
}

/** The smallest frame the middle of el lies in, leaving out the frames in skip. */
function frameAt(scene: Scene, el: Element, skip: ReadonlySet<string>): FrameEl | null {
  const mid = center(bounds(el, scene))
  let best: FrameEl | null = null
  for (const f of scene.elements) {
    if (!isFrame(f) || skip.has(f.id) || !inBox(mid, f)) continue
    if (!best || f.w * f.h <= best.w * best.h) best = f
  }
  return best
}

/**
 * Frames only of frames, never of themselves or in a circle: a reference
 * that closes a circle is dropped where it is found.
 */
function untangle(elements: Element[]): Element[] {
  const frames = new Set(elements.filter(isFrame).map((e) => e.id))
  const parent = new Map(elements.map((e) => [e.id, e.frame]))
  return elements.map((e) => {
    if (!e.frame) return e
    let ok = frames.has(e.frame) && e.frame !== e.id
    const seen = new Set<string>()
    for (let f = parent.get(e.frame); ok && f && !seen.has(f); f = parent.get(f)) {
      if (f === e.id) ok = false
      seen.add(f)
    }
    if (ok) return e
    parent.set(e.id, undefined)
    return withFrame(e, undefined)
  })
}

/** Puts every frame below what lies in it (the frames around it below it too); the rest keeps its order. */
export function orderFrames(scene: Scene): Scene {
  const byId = new Map(scene.elements.map((e) => [e.id, e]))
  const out: Element[] = []
  const done = new Set<string>()
  const emit = (e: Element, depth: number) => {
    if (done.has(e.id)) return
    const f = e.frame ? byId.get(e.frame) : undefined
    if (f && depth < scene.elements.length) emit(f, depth + 1)
    if (done.has(e.id)) return
    done.add(e.id)
    out.push(e)
  }
  for (const e of scene.elements) emit(e, 0)
  return out.every((e, i) => e === scene.elements[i]) ? scene : { ...scene, elements: out }
}

/**
 * After elements moved, were made or changed size: each of them lies in the
 * smallest frame its middle is in now, or in none. What moved along with its
 * frame stays in it.
 */
export function settle(scene: Scene, ids: Iterable<string>): Scene {
  const moved = withContents(scene, ids)
  let changed = false
  const elements = scene.elements.map((e) => {
    if (!moved.has(e.id) || (e.frame && moved.has(e.frame))) return e
    const f = frameAt(scene, e, isFrame(e) ? withContents(scene, [e.id]) : new Set([e.id]))
    const next = withFrame(e, f?.id)
    if (next !== e) changed = true
    return next
  })
  return changed ? orderFrames({ ...scene, elements: untangle(elements) }) : scene
}

/**
 * After a frame was drawn or changed size: it lies in the frame around it,
 * what lies wholly in it now joins it, and what left it leaves.
 */
export function enclose(scene: Scene, frameId: string): Scene {
  let next = settle(scene, [frameId])
  const f = find(next, frameId)
  if (!f || !isFrame(f)) return next
  const own = withContents(next, [frameId])
  const ids = next.elements
    .filter((e) => e.id !== frameId && (e.frame === frameId || (!own.has(e.id) && contains(f, bounds(e, next)))))
    .map((e) => e.id)
  next = settle(next, ids)
  return next
}

// ---------------------------------------------------------------------------
// Groups and locks

/** The group of el that is picked as one where scope is entered: the outermost group below scope. */
export function groupAt(el: Element, scope: string | null): string | null {
  const gs = el.groups ?? []
  let i = scope ? gs.indexOf(scope) : gs.length
  if (i < 0) i = gs.length
  return i > 0 ? gs[i - 1]! : null
}

/** The ids picked together with el where scope is entered: its group there, or el alone. */
export function unitOf(scene: Scene, el: Element, scope: string | null = null): string[] {
  const g = groupAt(el, scope)
  return g ? scene.elements.filter((e) => e.groups?.includes(g)).map((e) => e.id) : [el.id]
}

/** The selection as the parts picked as one (groups or single elements), in stacking order. */
export function unitsOf(scene: Scene, ids: ReadonlySet<string>, scope: string | null = null): string[][] {
  const seen = new Set<string>()
  const out: string[][] = []
  for (const e of scene.elements) {
    if (!ids.has(e.id) || seen.has(e.id)) continue
    const unit = unitOf(scene, e, scope).filter((id) => ids.has(id))
    for (const id of unit) seen.add(id)
    out.push(unit)
  }
  return out
}

/** Groups no longer than this many levels. */
const MAX_DEPTH = 16

/** Makes one group of ids; inside an entered group (scope) the new group lies within it. */
export function group(scene: Scene, ids: ReadonlySet<string>, scope: string | null = null): Scene {
  const picked = scene.elements.filter((e) => ids.has(e.id))
  if (picked.length < 2 || picked.some((e) => (e.groups?.length ?? 0) >= MAX_DEPTH)) return scene
  const g = newId()
  const elements = scene.elements.map((e) => {
    if (!ids.has(e.id)) return e
    const gs = e.groups ?? []
    const i = scope ? gs.indexOf(scope) : -1
    return { ...e, groups: i >= 0 ? [...gs.slice(0, i), g, ...gs.slice(i)] : [...gs, g] }
  })
  return { ...scene, elements }
}

/** Ends the groups ids make up whole (the outermost ones below an entered group). */
export function ungroup(scene: Scene, ids: ReadonlySet<string>, scope: string | null = null): Scene {
  const ending = new Set<string>()
  for (const e of scene.elements) {
    const g = ids.has(e.id) ? groupAt(e, scope) : null
    if (g) ending.add(g)
  }
  for (const e of scene.elements) for (const g of e.groups ?? []) if (ending.has(g) && !ids.has(e.id)) ending.delete(g)
  if (ending.size === 0) return scene
  const elements = scene.elements.map((e) => (e.groups?.some((g) => ending.has(g)) ? withGroups(e, e.groups.filter((g) => !ending.has(g))) : e))
  return { ...scene, elements }
}

function withGroups<E extends Element>(e: E, groups: string[]): E {
  const { groups: _, ...rest } = e
  return (groups.length ? { ...rest, groups } : rest) as E
}

/** Drops the groups that have a single element left. */
function pruneGroups(elements: Element[]): Element[] {
  const count = new Map<string, number>()
  for (const e of elements) for (const g of e.groups ?? []) count.set(g, (count.get(g) ?? 0) + 1)
  return elements.map((e) => (e.groups?.some((g) => count.get(g)! < 2) ? withGroups(e, e.groups.filter((g) => count.get(g)! >= 2)) : e))
}

/** Locks or unlocks elements. */
export function setLocked(scene: Scene, ids: ReadonlySet<string>, locked: boolean): Scene {
  let changed = false
  const elements = scene.elements.map((e) => {
    if (!ids.has(e.id) || (e.locked === true) === locked) return e
    changed = true
    if (locked) return { ...e, locked: true }
    const { locked: _, ...rest } = e
    return rest as Element
  })
  return changed ? { ...scene, elements } : scene
}

// ---------------------------------------------------------------------------
// Aligning and distributing

export type AlignTo = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'

/** A line held at both ends: it follows its elements and is not lined up itself. */
const held = (scene: Scene, unit: readonly string[]) =>
  unit.every((id) => {
    const e = find(scene, id)
    return e !== undefined && isLinear(e) && e.start !== null && e.end !== null
  })

/**
 * Moves each unit by its own distance (with what lies in its frames); lines
 * stay bound to their elements and follow them.
 */
function shiftUnits(scene: Scene, moves: readonly { ids: readonly string[]; dx: number; dy: number }[]): Scene {
  const by = new Map<string, Pt>()
  for (const m of moves) {
    if (m.dx === 0 && m.dy === 0) continue
    for (const id of withContents(scene, m.ids)) by.set(id, [m.dx, m.dy])
  }
  if (by.size === 0) return scene
  const elements = scene.elements.map((e) => {
    const d = by.get(e.id)
    return d ? translate(e, d[0], d[1]) : e
  })
  return settle(reattach({ ...scene, elements }, new Set(by.keys())), moves.flatMap((m) => m.ids))
}

function unitBoxes(scene: Scene, units: readonly (readonly string[])[]): { ids: readonly string[]; box: Box }[] {
  return units.flatMap((ids) => {
    const box = held(scene, ids) ? null : sceneBounds(scene, new Set(ids))
    return box ? [{ ids, box }] : []
  })
}

/** Lines up units (groups or single elements, each a list of ids) with the outermost one on a side or their middle. */
export function align(scene: Scene, units: readonly (readonly string[])[], to: AlignTo): Scene {
  const items = unitBoxes(scene, units)
  const all = union(items.map((i) => i.box))
  if (items.length < 2 || !all) return scene
  const moves = items.map(({ ids, box: b }) => {
    let dx = 0
    let dy = 0
    if (to === 'left') dx = all.x - b.x
    else if (to === 'center') dx = all.x + all.w / 2 - (b.x + b.w / 2)
    else if (to === 'right') dx = all.x + all.w - (b.x + b.w)
    else if (to === 'top') dy = all.y - b.y
    else if (to === 'middle') dy = all.y + all.h / 2 - (b.y + b.h / 2)
    else dy = all.y + all.h - (b.y + b.h)
    return { ids, dx: round(dx), dy: round(dy) }
  })
  return shiftUnits(scene, moves)
}

/**
 * Spaces units evenly along an axis between the outermost ones: equal gaps
 * between them, or, where they overlap, equal steps between their middles.
 */
export function distribute(scene: Scene, units: readonly (readonly string[])[], axis: 'x' | 'y'): Scene {
  const items = unitBoxes(scene, units)
  if (items.length < 3) return scene
  const pos = (b: Box) => (axis === 'x' ? b.x : b.y)
  const size = (b: Box) => (axis === 'x' ? b.w : b.h)
  const mid = (b: Box) => pos(b) + size(b) / 2
  items.sort((a, b) => mid(a.box) - mid(b.box))
  const start = Math.min(...items.map((i) => pos(i.box)))
  const end = Math.max(...items.map((i) => pos(i.box) + size(i.box)))
  const gap = (end - start - items.reduce((sum, i) => sum + size(i.box), 0)) / (items.length - 1)
  const first = mid(items[0]!.box)
  const step = (mid(items[items.length - 1]!.box) - first) / (items.length - 1)
  let at = start
  const moves = items.map(({ ids, box }, i) => {
    let d: number
    if (gap >= 0) {
      d = at - pos(box)
      at += size(box) + gap
    } else {
      d = first + i * step - mid(box)
    }
    d = round(d)
    return axis === 'x' ? { ids, dx: d, dy: 0 } : { ids, dx: 0, dy: d }
  })
  return shiftUnits(scene, moves)
}

// ---------------------------------------------------------------------------
// Untrusted scenes

export const LIMITS = {
  elements: 5000,
  penPoints: 5000,
  linePoints: 500,
  text: 10000,
  coordinate: 1e6,
  size: 1e6,
  files: 300,
}

const ID = /^[A-Za-z0-9_-]{1,40}$/
export const DATA_IMAGE = /^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/
// Characters XML does not allow, kept out of every text.
// eslint-disable-next-line no-control-regex
const NOT_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g

const obj = (v: unknown): Record<string, unknown> | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null
const num = (v: unknown, lo: number, hi: number, dflt: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt
const coord = (v: unknown) => num(v, -LIMITS.coordinate, LIMITS.coordinate, 0)
const oneOf = <T extends string>(v: unknown, options: readonly T[], dflt: T): T =>
  typeof v === 'string' && (options as readonly string[]).includes(v) ? (v as T) : dflt
const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, LIMITS.text).replace(NOT_XML, '') : '')

function point(v: unknown): Pt | null {
  if (!Array.isArray(v) || v.length !== 2) return null
  return [coord(v[0]), coord(v[1])]
}

function common(o: Record<string, unknown>, id: string): Common {
  const out: Common = {
    id,
    stroke: isColor(o.stroke) ? o.stroke : ('ink' as Color),
    width: num(o.width, 0.5, 16, 2),
    dash: oneOf(o.dash, ['solid', 'dashed', 'dotted'] as const, 'solid'),
    seed: Math.floor(num(o.seed, 0, 2 ** 31 - 1, 1)),
  }
  // Only what is set: older files and plain elements stay as they were.
  if (Array.isArray(o.groups)) {
    const groups = [...new Set(o.groups.slice(0, 4 * MAX_DEPTH).filter((g): g is string => typeof g === 'string' && ID.test(g)))].slice(0, MAX_DEPTH)
    if (groups.length) out.groups = groups
  }
  if (o.locked === true) out.locked = true
  // Checked against the other elements in sanitizeScene.
  if (typeof o.frame === 'string' && ID.test(o.frame) && o.frame !== id) out.frame = o.frame
  return out
}

function textStyle(o: Record<string, unknown>): TextStyle {
  return {
    text: text(o.text),
    font: oneOf(o.font, FONTS, 'sans'),
    size: num(o.size, 6, 200, 20),
    align: oneOf(o.align, ['left', 'center', 'right'] as const, 'center'),
  }
}

function box(o: Record<string, unknown>): Box {
  return { x: coord(o.x), y: coord(o.y), w: num(o.w, 0, LIMITS.size, 0), h: num(o.h, 0, LIMITS.size, 0) }
}

/** The angle, only when turned: upright elements stay as older files have them. */
function turned(o: Record<string, unknown>): { angle?: number } {
  const angle = normAngle(num(o.angle, -1e6, 1e6, 0))
  return angle ? { angle } : {}
}

function sanitizeElement(v: unknown, files: Record<string, FileData>): Element | null {
  const o = obj(v)
  if (!o || typeof o.id !== 'string' || !ID.test(o.id)) return null
  const base = common(o, o.id)
  switch (o.type) {
    case 'rect':
    case 'ellipse':
    case 'diamond':
    case 'triangle':
    case 'hexagon':
    case 'parallelogram':
    case 'cylinder':
    case 'star':
    case 'cloud':
      return {
        ...base, ...box(o), ...textStyle(o), type: o.type,
        fill: o.fill === 'none' || !isColor(o.fill) ? 'none' : o.fill,
        rounded: o.rounded === true,
        flip: o.flip === true && FLIPPABLE.has(o.type),
        // Only when set, like the angle: older files have no such place.
        ...(o.valign === 'top' || o.valign === 'bottom' ? { valign: o.valign } : {}),
        ...turned(o),
      }
    case 'text':
      return { ...base, ...box(o), ...textStyle(o), type: 'text', align: oneOf(o.align, ['left', 'center', 'right'] as const, 'left'), ...turned(o) }
    case 'frame':
      return {
        ...base, ...box(o), ...textStyle(o), type: 'frame',
        align: oneOf(o.align, ['left', 'center', 'right'] as const, 'left'),
        fill: o.fill === 'none' || !isColor(o.fill) ? 'none' : o.fill,
        rounded: o.rounded === true,
      }
    case 'image':
      if (typeof o.file !== 'string' || !files[o.file]) return null
      return { ...base, ...box(o), type: 'image', file: o.file, mono: o.mono === true, ...turned(o) }
    case 'icon':
      // Only icons dendronotes knows: the picture comes from it, never from the file.
      if (typeof o.icon !== 'string' || !builtinIcon(o.icon)) return null
      return { ...base, ...box(o), type: 'icon', icon: o.icon, ...turned(o) }
    case 'line':
    case 'arrow': {
      const pts = Array.isArray(o.points) ? o.points.slice(0, LIMITS.linePoints).map(point).filter((p): p is Pt => p !== null) : []
      if (pts.length < 2) return null
      const bind = (b: unknown): Binding | null => {
        const bo = obj(b)
        if (!bo || typeof bo.id !== 'string' || !ID.test(bo.id)) return null
        const at = Array.isArray(bo.at) ? bo.at : null
        const unit = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1
        return at && at.length === 2 && unit(at[0]) && unit(at[1]) ? { id: bo.id, at: [at[0] as number, at[1] as number] } : { id: bo.id }
      }
      const lo = obj(o.label)
      const label: LabelPlace | null = lo ? { at: num(lo.at, 0, 1, 0.5), off: point(lo.off) ?? [0, 0], ...turned(lo) } : null
      return {
        ...base, ...textStyle(o), type: o.type,
        ...(label ? { label } : {}),
        points: pts,
        // Files from before curves knew only straight and right-angled lines.
        path: oneOf(o.path, LINE_PATHS, o.elbow === true ? 'elbow' : 'straight'),
        start: bind(o.start),
        end: bind(o.end),
        startHead: oneOf(o.startHead, HEADS, 'none'),
        endHead: oneOf(o.endHead, HEADS, o.type === 'arrow' ? 'arrow' : 'none'),
      }
    }
    case 'pen': {
      const pts = Array.isArray(o.points) ? o.points.slice(0, LIMITS.penPoints).map(point).filter((p): p is Pt => p !== null) : []
      if (pts.length === 0) return null
      return { ...base, type: 'pen', points: pts }
    }
  }
  return null
}

/** A safe scene from parsed JSON (and the pictures found in the file), or null. */
export function sanitizeScene(raw: unknown, files: Record<string, FileData> = {}): Scene | null {
  const o = obj(raw)
  if (!o || o.version !== 1 || !Array.isArray(o.elements)) return null
  const safeFiles: Record<string, FileData> = {}
  for (const [k, f] of Object.entries(files).slice(0, LIMITS.files)) {
    if (ID.test(k) && DATA_IMAGE.test(f.src)) safeFiles[k] = { src: f.src, w: num(f.w, 1, 1e4, 1), h: num(f.h, 1, 1e4, 1) }
  }
  const seen = new Set<string>()
  const elements: Element[] = []
  for (const v of o.elements.slice(0, LIMITS.elements)) {
    const el = sanitizeElement(v, safeFiles)
    if (!el || seen.has(el.id)) continue
    seen.add(el.id)
    elements.push(el)
  }
  // Bindings only to elements lines can stick to.
  const boxes = new Set(elements.filter(isBox).map((e) => e.id))
  const clean = elements.map((e) => {
    if (!isLinear(e)) return e
    const ok = (b: Binding | null) => (b && boxes.has(b.id) ? b : null)
    return { ...e, start: ok(e.start), end: ok(e.end) }
  })
  // Frames only of existing frames, never in a circle, each below what lies in it.
  const scene = { version: 1 as const, elements: untangle(clean), files: safeFiles, sketchy: o.sketchy === true }
  return pruneFiles(orderFrames(scene))
}
