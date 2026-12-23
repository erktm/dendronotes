// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { approxMeasure } from './render'
import { type Element, type Scene, add, emptyScene } from './scene'
import { parseDrawing, toSVG } from './svg'
import { drawingTitle, isDrawingPath } from './paths'

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

const common = { width: 2, dash: 'solid', seed: 11 } as const
const type = { font: 'sans', size: 20, align: 'center' } as const

/** A drawing with every kind of element (the shared test file). */
function sample(sketchy: boolean): Scene {
  const els: Element[] = [
    { ...common, ...type, id: 'beds', type: 'rect', x: 0, y: 0, w: 160, h: 80, stroke: 'green', fill: 'green', rounded: true, flip: false, text: 'Beds & <paths>' },
    { ...common, ...type, id: 'pond', type: 'ellipse', x: 320, y: 0, w: 140, h: 90, stroke: 'blue', fill: 'none', rounded: false, flip: false, text: 'Pond', dash: 'dashed' },
    { ...common, ...type, id: 'gate', type: 'diamond', x: 160, y: 200, w: 120, h: 80, stroke: 'ink', fill: 'yellow', rounded: false, flip: false, text: '' },
    {
      ...common, ...type, id: 'walk', type: 'arrow', points: [[0, 0], [1, 1]], path: 'straight', start: { id: 'beds' }, end: { id: 'pond' },
      startHead: 'dot', endHead: 'triangle', stroke: 'ink', text: 'path',
    },
    {
      ...common, ...type, id: 'hose', type: 'line', points: [[0, 0], [1, 1]], path: 'elbow', start: { id: 'gate' }, end: { id: 'pond' },
      startHead: 'none', endHead: 'arrow', stroke: 'red', dash: 'dotted', text: '',
    },
    { ...common, ...type, id: 'note', type: 'text', x: 0, y: 320, w: 120, h: 50, stroke: 'violet', text: 'Plant in\nMay', align: 'left', font: 'serif' },
    { ...common, id: 'tree', type: 'image', x: 340, y: 220, w: 48, h: 48, stroke: 'ink', file: 'f1', mono: false },
    { ...common, id: 'bush', type: 'image', x: 400, y: 220, w: 48, h: 48, stroke: 'blue', file: 'f1', mono: true },
    { ...common, id: 'twig', type: 'pen', points: [[20, 420], [30, 425], [45, 418], [60, 430]], stroke: 'orange' },
    { ...common, id: 'db', type: 'icon', icon: 'database', x: 200, y: 360, w: 48, h: 48, stroke: 'teal' },
    { ...common, ...type, id: 'seed', type: 'triangle', x: 0, y: 480, w: 100, h: 90, stroke: 'green', fill: 'green', rounded: false, flip: false, text: 'Seed' },
    { ...common, ...type, id: 'root', type: 'triangle', x: 140, y: 480, w: 100, h: 90, stroke: 'orange', fill: 'none', rounded: false, flip: true, text: '' },
    { ...common, ...type, id: 'hive', type: 'hexagon', x: 280, y: 480, w: 120, h: 90, stroke: 'yellow', fill: 'yellow', rounded: false, flip: false, text: 'Hive' },
    { ...common, ...type, id: 'path', type: 'parallelogram', x: 440, y: 480, w: 140, h: 70, stroke: 'ink', fill: 'none', rounded: false, flip: false, text: 'Path' },
    { ...common, ...type, id: 'back', type: 'parallelogram', x: 620, y: 480, w: 140, h: 70, stroke: 'ink', fill: 'none', rounded: false, flip: true, text: '', dash: 'dashed' },
    { ...common, ...type, id: 'tank', type: 'cylinder', x: 0, y: 640, w: 100, h: 120, stroke: 'blue', fill: 'blue', rounded: false, flip: false, text: 'Rain' },
    { ...common, ...type, id: 'sun', type: 'star', x: 160, y: 640, w: 120, h: 115, stroke: 'orange', fill: 'orange', rounded: false, flip: false, text: '' },
    { ...common, ...type, id: 'sky', type: 'cloud', x: 340, y: 640, w: 180, h: 110, stroke: 'ink', fill: 'none', rounded: false, flip: false, text: 'Weather' },
    {
      ...common, ...type, id: 'rain', type: 'arrow', points: [[0, 0], [1, 1]], path: 'curved', start: { id: 'sky' }, end: { id: 'tank' },
      startHead: 'none', endHead: 'arrow', stroke: 'blue', text: '',
    },
    // A curve through a point of its own, a line with a corner set, right angles with theirs.
    {
      ...common, ...type, id: 'vine', type: 'arrow', points: [[0, 0], [300, 610], [1, 1]], path: 'curved', start: { id: 'seed' }, end: { id: 'path' },
      startHead: 'none', endHead: 'arrow', stroke: 'green', text: 'grows', label: { at: 0.3, off: [0, -24] },
    },
    {
      ...common, ...type, id: 'fence', type: 'line', points: [[600, 300], [700, 260], [760, 330]], path: 'straight', start: null, end: null,
      startHead: 'none', endHead: 'none', stroke: 'ink', text: '',
    },
    {
      ...common, ...type, id: 'pipe', type: 'arrow', points: [[0, 0], [340, 384], [1, 1]], path: 'elbow', start: { id: 'db' }, end: { id: 'hive' },
      startHead: 'none', endHead: 'arrow', stroke: 'teal', text: '',
    },
    // Turned: a shape with its label, a picture in one color, and a label turned on its own.
    { ...common, ...type, id: 'bench', type: 'rect', x: 600, y: 640, w: 120, h: 50, stroke: 'orange', fill: 'orange', rounded: true, flip: false, text: 'Bench', angle: 30 },
    { ...common, id: 'leaf', type: 'image', x: 800, y: 640, w: 48, h: 48, stroke: 'green', file: 'f1', mono: true, angle: 45 },
    {
      ...common, ...type, id: 'rest', type: 'arrow', points: [[0, 0], [1, 1]], path: 'straight', start: { id: 'bench', at: [1, 0.5] }, end: { id: 'leaf' },
      startHead: 'none', endHead: 'arrow', stroke: 'ink', text: 'rest', label: { at: 0.5, off: [0, -20], angle: 15 },
    },
    // A frame with a group in it, one of them locked.
    { ...common, ...type, id: 'vlan', type: 'frame', x: 600, y: 0, w: 320, h: 200, stroke: 'blue', fill: 'blue', rounded: true, text: 'VLAN 20', align: 'left', dash: 'dashed', size: 14 },
    { ...common, ...type, id: 'host', type: 'rect', x: 640, y: 60, w: 100, h: 60, stroke: 'ink', fill: 'none', rounded: false, flip: false, text: 'Host', valign: 'top', frame: 'vlan', groups: ['pair'] },
    { ...common, id: 'sw', type: 'icon', icon: 'switch', x: 800, y: 60, w: 64, h: 64, stroke: 'ink', frame: 'vlan', groups: ['pair'], locked: true },
  ]
  const s = add({ ...emptyScene(), sketchy, files: { f1: { src: PNG, w: 1, h: 1 } } }, ...els)
  return s
}

describe('drawing files', () => {
  it('read back what they were written from', () => {
    for (const sketchy of [false, true]) {
      const scene = sample(sketchy)
      expect(parseDrawing(toSVG(scene, approxMeasure))).toEqual(scene)
    }
  })

  it('match the shared test files the server checks', async () => {
    // The Go tests run internal/drawing.Check on these files; after changing
    // the format, write them anew with `npx vitest run -u`.
    await expect(toSVG(sample(false), approxMeasure)).toMatchFileSnapshot('../testdata/drawing.svg')
    await expect(toSVG(sample(true), approxMeasure)).toMatchFileSnapshot('../testdata/drawing-sketchy.svg')
  })

  it('keep frames, groups and locks in the scene and draw frame titles', () => {
    const svg = toSVG(sample(false), approxMeasure)
    expect(svg).toContain('"frame":"vlan"')
    expect(svg).toContain('"groups":["pair"]')
    expect(svg).toContain('"locked":true')
    expect(svg).toMatch(/<text[^>]*font-weight="600"[^>]*><tspan[^>]*>VLAN 20<\/tspan>/)
  })

  it('escape text and keep pictures once', () => {
    const svg = toSVG(sample(false), approxMeasure)
    expect(svg).not.toContain('<paths>')
    expect(svg).toContain('Beds &amp; &lt;paths&gt;')
    expect(svg.split(PNG).length - 1).toBe(1)
    expect(svg).toContain('<use href="#file-f1"')
  })

  it('draw a single-color picture in its color: a rect masked by the picture', () => {
    const svg = toSVG(sample(false), approxMeasure)
    expect(svg).toContain('<mask id="tint-bush" mask-type="alpha"><use href="#file-f1" x="400" y="220" width="48" height="48"/></mask>')
    expect(svg).toContain('<rect x="400" y="220" width="48" height="48" class="t-blue" mask="url(#tint-bush)"/>')
    expect(svg).toContain('.t-blue{fill:')
  })

  it('size the canvas to the drawing', () => {
    expect(toSVG(emptyScene(), approxMeasure)).toContain('viewBox="0 0 400 300" width="400" height="300"')
    const svg = toSVG(sample(false), approxMeasure)
    const [, x, y] = /viewBox="(-?\d+) (-?\d+)/.exec(svg)!
    expect(Number(x)).toBeLessThan(0)
    expect(Number(y)).toBeLessThan(0)
  })

  it('without a scene are not drawings', () => {
    expect(parseDrawing('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>')).toBeNull()
    expect(parseDrawing('<svg xmlns="http://www.w3.org/2000/svg"><metadata>{broken</metadata></svg>')).toBeNull()
    expect(parseDrawing('not xml')).toBeNull()
  })

  it('from elsewhere bring nothing but their scene', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"><metadata id="dendronotes-drawing">{"version":1,"elements":[
      {"id":"a","type":"image","file":"x","x":0,"y":0,"w":5,"h":5},
      {"id":"b","type":"text","x":0,"y":0,"w":5,"h":5,"text":"hi","stroke":"red"}]}</metadata>
      <symbol id="file-x" viewBox="0 0 5 5"><image href="https://evil.example/t.png"/></symbol>
      <script>alert(1)</script></svg>`
    const scene = parseDrawing(svg)!
    expect(scene.elements.map((e) => e.id)).toEqual(['b'])
    expect(scene.files).toEqual({})
  })
})

describe('drawing paths', () => {
  it('end in .drawing.svg', () => {
    expect(isDrawingPath('Garden/Plan.drawing.svg')).toBe(true)
    expect(isDrawingPath('Plan.DRAWING.SVG')).toBe(true)
    expect(isDrawingPath('Plan.svg')).toBe(false)
    expect(drawingTitle('Garden/Plan.drawing.svg')).toBe('Plan')
  })
})
