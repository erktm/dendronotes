// What an element looks like: a short list of SVG primitives. The same
// primitives become the markup of a saved file (svg.ts) and the DOM in the
// app (dom.ts), so a drawing looks the same in both.

import { type Color, PAPER_CLASS, solidClass, strokeClass, tintClass } from './colors'
import {
  type Box,
  type Pt,
  center,
  cloudArcs,
  cylinderRy,
  hexagonInset,
  outlinePolygon,
  parallelogramSkew,
  round,
  starCenter,
} from './geometry'
import {
  type Dash,
  type Element,
  type FontFamily,
  type FrameEl,
  type Head,
  type LinearEl,
  type Scene,
  type ShapeEl,
  type TextEl,
  type TextStyle,
  angleOf,
  iconFit,
  isShape,
  outlineOf,
  route,
  trace,
} from './scene'
import { aimFrom, along, curveTrace } from './path'
import { sketchArc, sketchBumps, sketchCurve, sketchEllipse, sketchLines, sketchRoundRect, smooth } from './sketch'
import { builtinIcon } from './icons'

export interface TextLine {
  x: number
  y: number
  text: string
}

export interface Prim {
  tag: 'rect' | 'ellipse' | 'path' | 'circle' | 'text' | 'image'
  attrs: Record<string, string>
  /** text: one tspan per line. */
  lines?: TextLine[]
  /** image: the picture (a key into Scene.files). */
  file?: string
  /**
   * image: draw only the shape of the picture, filled with a color class (a
   * rect masked by the picture's alpha; id names the mask within a file).
   */
  tint?: { id: string; class: string }
}

/** Width of a text in pixels at a font and size. */
export type Measure = (text: string, font: FontFamily, size: number) => number

/** A rough guess without a browser (tests, or when no canvas is available). */
export const approxMeasure: Measure = (text, font, size) => [...text].length * size * (font === 'mono' ? 0.6 : 0.53)

export const FONT_FAMILIES: Record<FontFamily, string> = {
  sans: "'Inter Variable', Inter, ui-sans-serif, system-ui, sans-serif",
  serif: "'Source Serif 4 Variable', 'Source Serif 4', Georgia, serif",
  mono: "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, Menlo, monospace",
}

export const LINE_HEIGHT = 1.25
/** Space between a shape's outline and its label. */
const PADDING = 8

const f = (n: number) => String(round(n))
const fine = (n: number) => String(Math.round(n * 10000) / 10000)

// ---------------------------------------------------------------------------
// Text

/** Splits text into lines, wrapping words at maxWidth when given. */
export function wrap(text: string, font: FontFamily, size: number, maxWidth: number | null, measure: Measure): string[] {
  const out: string[] = []
  for (const para of text.split('\n')) {
    if (maxWidth === null || measure(para, font, size) <= maxWidth) {
      out.push(para)
      continue
    }
    let line = ''
    for (const word of para.split(/(\s+)/)) {
      const next = line + word
      if (line !== '' && measure(next.trimEnd(), font, size) > maxWidth) {
        out.push(line.trimEnd())
        line = word.trimStart()
      } else {
        line = next
      }
      // A word longer than the line is broken between characters.
      while (measure(line, font, size) > maxWidth && [...line].length > 1) {
        const chars = [...line]
        let n = chars.length - 1
        while (n > 1 && measure(chars.slice(0, n).join(''), font, size) > maxWidth) n--
        out.push(chars.slice(0, n).join(''))
        line = chars.slice(n).join('')
      }
    }
    out.push(line.trimEnd())
  }
  return out
}

/** The size of free text. */
export function textBox(style: TextStyle, measure: Measure): { w: number; h: number } {
  const lines = style.text.split('\n')
  const w = Math.max(...lines.map((l) => measure(l, style.font, style.size)), style.size / 2)
  return { w: Math.ceil(w), h: Math.ceil(lines.length * style.size * LINE_HEIGHT) }
}

/** The lines of a text block, vertically centered on cy, aligned within [left, left+width]. */
function textPrim(style: TextStyle, lines: string[], left: number, width: number, top: number, color: Color): Prim {
  const lh = style.size * LINE_HEIGHT
  const anchor = style.align === 'left' ? 'start' : style.align === 'right' ? 'end' : 'middle'
  const x = style.align === 'left' ? left : style.align === 'right' ? left + width : left + width / 2
  return {
    tag: 'text',
    attrs: {
      class: solidClass(color),
      'font-family': FONT_FAMILIES[style.font],
      'font-size': f(style.size),
      'text-anchor': anchor,
    },
    // The baseline of each line sits a little below the middle of its line box.
    lines: lines.map((text, i) => ({ x: round(x), y: round(top + i * lh + lh / 2 + style.size * 0.35), text })),
  }
}

/** The room a shape has for its label where the label goes: its width around cx, and from top to bottom. */
export interface LabelArea {
  x: number
  w: number
  /** The middle of a label in the middle. */
  mid: number
  /** Where a label at the top starts and one at the bottom ends, so that its corners stay inside. */
  top: number
  bottom: number
}

export function labelArea(el: ShapeEl): LabelArea {
  const up = el.valign === 'top'
  const down = el.valign === 'bottom'
  let [cx, mid] = center(el)
  let w = el.w
  let top = PADDING
  let bottom = el.h - PADDING
  switch (outlineOf(el)) {
    case 'ellipse':
      w = el.w * 0.72
      top = el.h * 0.15
      bottom = el.h * 0.85
      break
    case 'cloud':
      // The bumps at the sides sit low: further up only a narrower label fits.
      w = el.w * (up ? 0.6 : 0.7)
      top = el.h * 0.1
      bottom = el.h * 0.82
      break
    case 'diamond':
      w = el.w * 0.5
      top = el.h * 0.25
      bottom = el.h * 0.75
      break
    case 'triangle':
      w = el.w * (up ? 0.4 : 0.6)
      mid += el.h / 6
      top = el.h * 0.4
      break
    case 'triangle-down':
      w = el.w * (down ? 0.4 : 0.6)
      mid -= el.h / 6
      bottom = el.h * 0.6
      break
    case 'hexagon':
      w = el.w - hexagonInset(el) * (up || down ? 1.5 : 1)
      top = Math.max(PADDING, el.h / 8)
      bottom = el.h - top
      break
    case 'parallelogram':
    case 'parallelogram-flip': {
      const k = parallelogramSkew(el)
      const leans = outlineOf(el) === 'parallelogram' ? 1 : -1
      w = el.w - k * (up || down ? 1.5 : 1)
      if (up || down) cx += (leans * (up ? k : -k)) / 4
      break
    }
    case 'star':
      w = el.w * 0.42
      mid = starCenter(el)[1]
      top = el.h * 0.38
      bottom = el.h * 0.78
      break
    case 'cylinder': {
      // The bottom is round: a narrower label goes further down.
      const ry = cylinderRy(el)
      w = el.w * (down ? 0.8 : 1)
      mid += ry
      top = 2 * ry + PADDING / 2
      bottom = el.h - ry * 0.4
      break
    }
  }
  const lw = Math.max(w - 2 * PADDING, el.size)
  return { x: cx - lw / 2, w: lw, mid, top: el.y + top, bottom: el.y + bottom }
}

/** Where a label of this height starts. One too tall for its place moves on until it is centered. */
export function labelTop(el: ShapeEl, area: LabelArea, height: number): number {
  const middle = area.mid - height / 2
  if (el.valign === 'top') return Math.min(area.top, middle)
  if (el.valign === 'bottom') return Math.max(area.bottom - height, middle)
  return middle
}

export function shapeLabel(el: ShapeEl, measure: Measure): Prim | null {
  if (el.text.trim() === '') return null
  const area = labelArea(el)
  const lines = wrap(el.text, el.font, el.size, area.w, measure)
  return textPrim(el, lines, area.x, area.w, labelTop(el, area, lines.length * el.size * LINE_HEIGHT), el.stroke)
}

/** Space between a frame's outline and its title. */
export const FRAME_PAD = 10

/** Where a frame's title goes: along the top, inside (its width; the lines start at y). */
export function frameTitleArea(el: FrameEl): Box {
  const w = Math.max(el.w - 2 * FRAME_PAD, el.size)
  return { x: el.x + el.w / 2 - w / 2, y: el.y + FRAME_PAD * 0.6, w, h: el.size * LINE_HEIGHT }
}

/** The lines of a frame's title and the box they cover (for hits), or null without a title. */
export function frameTitle(el: FrameEl, measure: Measure): { lines: string[]; box: Box } | null {
  if (el.text.trim() === '') return null
  const area = frameTitleArea(el)
  const lines = wrap(el.text, el.font, el.size, area.w, measure)
  const w = Math.min(area.w, Math.max(...lines.map((l) => measure(l, el.font, el.size))))
  const x = el.align === 'left' ? area.x : el.align === 'right' ? area.x + area.w - w : area.x + area.w / 2 - w / 2
  return { lines, box: { x, y: area.y, w, h: lines.length * el.size * LINE_HEIGHT } }
}

/** Where the middle of a line's label sits: its place along the line, moved off it. */
export function labelCenter(el: LinearEl, scene: Scene): Pt {
  const [x, y] = along(trace(el, scene), el.label?.at ?? 0.5)
  const off = el.label?.off ?? [0, 0]
  return [x + off[0], y + off[1]]
}

/** The box of a line's label (for hits and the knock-out behind it), level: a turned label turns around its middle. */
export function lineLabelBox(el: LinearEl, scene: Scene, measure: Measure): Box | null {
  if (el.text.trim() === '') return null
  const lines = el.text.split('\n')
  const w = Math.max(...lines.map((l) => measure(l, el.font, el.size)))
  const h = lines.length * el.size * LINE_HEIGHT
  const [mx, my] = labelCenter(el, scene)
  return { x: mx - w / 2 - 4, y: my - h / 2 - 2, w: w + 8, h: h + 4 }
}

/** How far a line's label is turned (degrees clockwise). */
export const labelAngle = (el: LinearEl): number => el.label?.angle ?? 0

/** SVG's rotate around a point, or null for no turn. */
export function rotation(deg: number, c: Pt): string | null {
  return deg ? `rotate(${fine(deg)} ${f(c[0])} ${f(c[1])})` : null
}

/** How an element is drawn turned: the transform of its group, or null when upright. */
export function turnOf(el: Element): string | null {
  return angleOf(el) ? rotation(angleOf(el), center(el as Box)) : null
}

// ---------------------------------------------------------------------------
// Strokes

function strokeAttrs(color: Color, width: number, dash: Dash): Record<string, string> {
  const a: Record<string, string> = { class: strokeClass(color), 'stroke-width': f(width) }
  if (dash === 'dashed') a['stroke-dasharray'] = `${f(width * 4)} ${f(width * 3)}`
  if (dash === 'dotted') {
    a['stroke-dasharray'] = `0 ${f(width * 2.5)}`
    a['stroke-linecap'] = 'round'
  }
  return a
}

const headLength = (width: number) => 8 + width * 3

function headPrims(head: Head, tip: Pt, from: Pt, color: Color, width: number): Prim[] {
  if (head === 'none') return []
  const angle = Math.atan2(tip[1] - from[1], tip[0] - from[0])
  if (head === 'dot') {
    return [{ tag: 'circle', attrs: { class: solidClass(color), cx: f(tip[0]), cy: f(tip[1]), r: f(2.5 + width) } }]
  }
  const len = headLength(width)
  const spread = head === 'triangle' ? 0.42 : 0.5
  const side = (s: number): Pt => [tip[0] - Math.cos(angle + s * spread) * len, tip[1] - Math.sin(angle + s * spread) * len]
  const [l, r] = [side(1), side(-1)]
  const d = `M${f(l[0])} ${f(l[1])}L${f(tip[0])} ${f(tip[1])}L${f(r[0])} ${f(r[1])}`
  const attrs = { class: strokeClass(color), 'stroke-width': f(width), 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }
  if (head === 'triangle') return [{ tag: 'path', attrs: { ...attrs, class: `${strokeClass(color)} ${solidClass(color)}`, d: d + 'Z' } }]
  return [{ tag: 'path', attrs: { ...attrs, fill: 'none', d } }]
}

function polyline(points: readonly Pt[]): string {
  return 'M' + points.map((p) => `${f(p[0])} ${f(p[1])}`).join('L')
}

// ---------------------------------------------------------------------------
// Elements

const cornerRadius = (el: ShapeEl) => Math.min(16, Math.min(el.w, el.h) * 0.2)

/** The plain outline of a shape (tag and geometry). */
function outlinePrim(el: ShapeEl): Prim {
  switch (el.type) {
    case 'rect': {
      const r = el.rounded ? cornerRadius(el) : 0
      const attrs: Record<string, string> = { x: f(el.x), y: f(el.y), width: f(el.w), height: f(el.h) }
      if (r) attrs.rx = f(r)
      return { tag: 'rect', attrs }
    }
    case 'ellipse': {
      const [cx, cy] = center(el)
      return { tag: 'ellipse', attrs: { cx: f(cx), cy: f(cy), rx: f(el.w / 2), ry: f(el.h / 2) } }
    }
    case 'cylinder': {
      const ry = cylinderRy(el)
      const arc = (x: number, y: number) => `A${f(el.w / 2)} ${f(ry)} 0 0 1 ${f(x)} ${f(y)}`
      const [left, right, top, bottom] = [el.x, el.x + el.w, el.y + ry, el.y + el.h - ry]
      // The body clockwise, then the front of the top the same way round, so
      // the fill stays whole (nonzero) and the front shows only as a line.
      const d = `M${f(left)} ${f(top)}${arc(right, top)}L${f(right)} ${f(bottom)}${arc(left, bottom)}Z` + `M${f(right)} ${f(top)}${arc(left, top)}`
      return { tag: 'path', attrs: { 'stroke-linejoin': 'round', d } }
    }
    case 'cloud': {
      const arcs = cloudArcs(el)
      const d =
        `M${f(arcs[0]!.from[0])} ${f(arcs[0]!.from[1])}` +
        arcs.map((a) => `A${f(a.rx)} ${f(a.ry)} 0 ${a.large ? 1 : 0} 1 ${f(a.to[0])} ${f(a.to[1])}`).join('') +
        'Z'
      return { tag: 'path', attrs: { 'stroke-linejoin': 'round', d } }
    }
    default:
      return { tag: 'path', attrs: { 'stroke-linejoin': 'round', d: polyline(outlinePolygon(el, outlineOf(el))!) + 'Z' } }
  }
}

/** The hand-drawn strokes of a shape's outline. */
function sketchOutline(el: ShapeEl): string {
  const [cx, cy] = center(el)
  switch (el.type) {
    case 'rect': {
      const r = el.rounded ? cornerRadius(el) : 0
      if (r > 0) return sketchRoundRect(el.x, el.y, el.w, el.h, r, el.seed)
      return sketchLines([[el.x, el.y], [el.x + el.w, el.y], [el.x + el.w, el.y + el.h], [el.x, el.y + el.h]], el.seed, true)
    }
    case 'ellipse':
      return sketchEllipse(cx, cy, el.w / 2, el.h / 2, el.seed)
    case 'cylinder': {
      const ry = cylinderRy(el)
      const rx = el.w / 2
      const [left, right, top, bottom] = [el.x, el.x + el.w, el.y + ry, el.y + el.h - ry]
      return (
        sketchEllipse(cx, top, rx, ry, el.seed) +
        sketchLines([[left, top], [left, bottom]], el.seed + 1) +
        sketchLines([[right, top], [right, bottom]], el.seed + 2) +
        sketchArc(cx, bottom, rx, ry, 0, Math.PI, el.seed + 3)
      )
    }
    case 'cloud':
      return sketchBumps(cloudArcs(el), el.seed)
    default:
      return sketchLines(outlinePolygon(el, outlineOf(el))!, el.seed, true)
  }
}

function shapePrims(el: ShapeEl, sketchy: boolean, measure: Measure): Prim[] {
  const out: Prim[] = []
  const stroke = strokeAttrs(el.stroke, el.width, el.dash)
  const shape = outlinePrim(el)
  if (!sketchy) {
    const attrs: Record<string, string> = { ...stroke, ...shape.attrs }
    if (el.fill === 'none') attrs.fill = 'none'
    else attrs.class = `${stroke.class} ${tintClass(el.fill)}`
    out.push({ tag: shape.tag, attrs })
  } else {
    if (el.fill !== 'none') out.push({ tag: shape.tag, attrs: { ...shape.attrs, class: tintClass(el.fill) } })
    out.push({ tag: 'path', attrs: { ...stroke, fill: 'none', 'stroke-linecap': 'round', d: sketchOutline(el) } })
  }
  const label = shapeLabel(el, measure)
  if (label) out.push(label)
  return out
}

function linearPrims(el: LinearEl, scene: Scene, sketchy: boolean, measure: Measure): Prim[] {
  const pts = route(el, scene)
  const curved = el.path === 'curved'
  const d = curved ? (sketchy ? sketchCurve(pts, el.seed, 1.5) : smooth(pts)) : sketchy ? sketchLines(pts, el.seed, false, 1.5) : polyline(pts)
  const out: Prim[] = [
    { tag: 'path', attrs: { ...strokeAttrs(el.stroke, el.width, el.dash), fill: 'none', 'stroke-linejoin': 'round', 'stroke-linecap': 'round', d } },
  ]
  if (pts.length >= 2) {
    // A head points the way the line ends: on a curve, along its last stretch
    // as long as the head.
    const course = curved ? curveTrace(pts) : pts
    const reach = curved ? headLength(el.width) : 1e-6
    const back = [...course].reverse()
    out.push(...headPrims(el.startHead, course[0]!, aimFrom(course, reach), el.stroke, el.width))
    out.push(...headPrims(el.endHead, back[0]!, aimFrom(back, reach), el.stroke, el.width))
  }
  const box = lineLabelBox(el, scene, measure)
  if (box) {
    const label: Prim[] = [
      { tag: 'rect', attrs: { class: PAPER_CLASS, x: f(box.x), y: f(box.y), width: f(box.w), height: f(box.h), rx: '4' } },
      textPrim({ ...el, align: 'center' }, el.text.split('\n'), box.x, box.w, box.y + 2, el.stroke),
    ]
    const turned = rotation(labelAngle(el), center(box))
    if (turned) for (const p of label) p.attrs.transform = turned
    out.push(...label)
  }
  return out
}

/** A frame: a rectangle like a shape's, its title along the top in a heavier face. */
function framePrims(el: FrameEl, sketchy: boolean, measure: Measure): Prim[] {
  const out = shapePrims({ ...el, type: 'rect', flip: false, text: '' }, sketchy, measure)
  const title = frameTitle(el, measure)
  if (title) {
    const area = frameTitleArea(el)
    const text = textPrim(el, title.lines, area.x, area.w, area.y, el.stroke)
    text.attrs['font-weight'] = '600'
    out.push(text)
  }
  return out
}

function textElPrims(el: TextEl): Prim[] {
  if (el.text === '') return []
  return [textPrim(el, el.text.split('\n'), el.x, el.w, el.y, el.stroke)]
}

/** The primitives of one element. */
export function primitives(el: Element, scene: Scene, measure: Measure): Prim[] {
  if (isShape(el)) return shapePrims(el, scene.sketchy, measure)
  switch (el.type) {
    case 'line':
    case 'arrow':
      return linearPrims(el, scene, scene.sketchy, measure)
    case 'text':
      return textElPrims(el)
    case 'frame':
      return framePrims(el, scene.sketchy, measure)
    case 'image':
      return [
        {
          tag: 'image',
          file: el.file,
          attrs: { x: f(el.x), y: f(el.y), width: f(el.w), height: f(el.h) },
          ...(el.mono ? { tint: { id: el.id, class: solidClass(el.stroke) } } : {}),
        },
      ]
    case 'icon': {
      const icon = builtinIcon(el.icon)
      const fit = iconFit(el)
      if (!icon || !fit) return []
      // Its lines fill the box, keeping their proportions; the line keeps its width.
      const { scale } = fit
      return [
        {
          tag: 'path',
          attrs: {
            class: strokeClass(el.stroke),
            fill: 'none',
            'stroke-width': f(el.width / scale),
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            transform: `translate(${f(fit.x)} ${f(fit.y)}) scale(${fine(scale)})`,
            d: icon.d,
          },
        },
      ]
    }
    case 'pen': {
      const attrs = { class: strokeClass(el.stroke), 'stroke-width': f(el.width), fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
      if (el.points.length === 1) {
        const [x, y] = el.points[0]!
        return [{ tag: 'circle', attrs: { class: solidClass(el.stroke), cx: f(x), cy: f(y), r: f(el.width / 2 + 0.5) } }]
      }
      return [{ tag: 'path', attrs: { ...attrs, d: smooth(el.points) } }]
    }
  }
}

/** The colors a scene uses (for the style sheet of a file). */
export function usedColors(scene: Scene): Set<Color> {
  const out = new Set<Color>()
  for (const e of scene.elements) {
    out.add(e.stroke)
    if ((isShape(e) || e.type === 'frame') && e.fill !== 'none') out.add(e.fill)
  }
  return out
}
