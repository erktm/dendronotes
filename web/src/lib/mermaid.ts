// Mermaid diagrams, loaded on demand with the first diagram shown (the
// library is large). Mermaid lays a diagram out in the page, because it
// measures text, so it renders into a hidden host. While it does, the DOM
// writes the CSP would refuse are made in an allowed way: style attributes
// on its own elements go through the CSSOM, and its <style> element is left
// out. What it returns is sanitized again (sanitizeDiagram) without any
// style; styles/diagrams.css colors it from the palette, light and dark.

import mermaid from 'mermaid'
import { sanitizeDiagram, styleToAttributes } from './markdown'

export type Diagram = { svg: SVGSVGElement } | { error: string }

/** Configuration a diagram's own directives or front matter may not change. */
const SECURE = [
  'secure',
  'securityLevel',
  'startOnLoad',
  'maxTextSize',
  'maxEdges',
  'suppressErrorRendering',
  'dompurifyConfig',
  'htmlLabels',
  'theme',
  'themeVariables',
  'themeCSS',
  'darkMode',
  'fontFamily',
  'altFontFamily',
  'legacyMathML',
  'forceLegacyMathML',
  'arrowMarkerAbsolute',
  'deterministicIds',
  'deterministicIDSeed',
]

let ready: Promise<void> | null = null

function setup(): Promise<void> {
  ready ??= (async () => {
    // Text is measured while rendering: the fonts must be there.
    await document.fonts?.ready
    const font = getComputedStyle(document.documentElement).getPropertyValue('--font-ui').trim() || 'sans-serif'
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
      // Labels as SVG text: HTML labels would need foreign content and style attributes.
      htmlLabels: false,
      theme: 'neutral',
      fontFamily: font,
      logLevel: 'fatal',
      secure: SECURE,
      sequence: { actorFontFamily: font, noteFontFamily: font, messageFontFamily: font },
      // Short dates, so the axis labels fit the column ("Mar 01").
      gantt: { axisFormat: '%b %d' },
    })
  })()
  return ready
}

let host: HTMLElement | null = null

/** The hidden element diagrams are laid out in (styled like a shown diagram). */
function renderHost(): HTMLElement {
  if (!host?.isConnected) {
    host = document.createElement('div')
    host.className = 'dn-diagram dn-diagram-host'
    host.setAttribute('aria-hidden', 'true')
    document.body.append(host)
  }
  return host
}

/**
 * Runs Mermaid without CSP violations. The CSP refuses style attributes and
 * inline style sheets, not the CSSOM, and Chrome also reports style
 * attributes in markup it parses (DOMPurify does). So, while Mermaid runs:
 * - a style attribute it sets on its own SVG, on elements not yet in the
 *   page or inside the host is applied through the CSSOM instead;
 * - its <style> element (colors we do not use) is not inserted;
 * - when it serializes its drawing in the host, the markup comes from a copy
 *   whose style attributes became presentation attributes (styleToAttributes),
 *   so no markup with style attributes is ever parsed.
 * Everything else in the page is left as it is.
 */
async function withinCSP<T>(root: HTMLElement, run: () => Promise<T>): Promise<T> {
  const element = Element.prototype
  const node = Node.prototype
  const { setAttribute } = element
  const { appendChild, insertBefore } = node
  const markup = Object.getOwnPropertyDescriptor(element, 'innerHTML')!
  const own = (n: Node) => n instanceof SVGElement || !n.isConnected || root.contains(n)
  const sheet = (n: Node) => n instanceof Element && n.localName === 'style' && !(n as HTMLElement).nonce

  element.setAttribute = function (this: Element, name: string, value: string) {
    if (name.toLowerCase() === 'style' && (this instanceof HTMLElement || this instanceof SVGElement) && own(this)) {
      this.style.cssText = String(value)
      return
    }
    setAttribute.call(this, name, value)
  }
  node.appendChild = function <N extends Node>(this: Node, child: N): N {
    return sheet(child) && own(this) ? child : (appendChild.call(this, child) as N)
  }
  node.insertBefore = function <N extends Node>(this: Node, child: N, ref: Node | null): N {
    return sheet(child) && own(this) ? child : (insertBefore.call(this, child, ref) as N)
  }
  Object.defineProperty(element, 'innerHTML', {
    ...markup,
    get(this: Element): string {
      if (this === root || !root.contains(this)) return markup.get!.call(this) as string
      // Cloning keeps the CSSOM styles without a check; the copy loses them.
      const copy = this.cloneNode(true) as Element
      for (const el of copy.querySelectorAll('[style]')) styleToAttributes(el)
      return markup.get!.call(copy) as string
    },
  })
  try {
    return await run()
  } finally {
    element.setAttribute = setAttribute
    node.appendChild = appendChild
    node.insertBefore = insertBefore
    Object.defineProperty(element, 'innerHTML', markup)
  }
}

/** The first line of an error, short enough to show under the code. */
function errorText(err: unknown): string {
  const text = err instanceof Error ? err.message : typeof err === 'string' ? err : String((err as { message?: unknown })?.message ?? '')
  const line = (text.split('\n').find((l) => l.trim()) ?? '').trim().replace(/:$/, '')
  return line.length > 160 ? `${line.slice(0, 159)}…` : line
}

let counter = 0

/** Renders one diagram to a sanitized SVG (a template, see instance). */
async function render(source: string): Promise<Diagram> {
  await setup()
  const root = renderHost()
  const box = document.createElement('div')
  root.append(box)
  const id = `dn-mermaid-${++counter}`
  try {
    const { svg } = await withinCSP(root, () => mermaid.render(id, source, box))
    const el = sanitizeDiagram(svg)
    return el ? { svg: el } : { error: '' }
  } catch (err) {
    return { error: errorText(err) }
  } finally {
    box.remove()
    document.getElementById(`d${id}`)?.remove()
  }
}

/**
 * A copy of a rendered diagram with ids of its own, so the same diagram can
 * show twice in a page (reading view and editor) and its markers, clips and
 * labels still point into the right copy. An id keeps what followed the
 * rendering's id (Mermaid's "-arrowhead", "-sequencenumber" …), which the
 * style sheet uses. It shows at its natural width and shrinks with the column.
 */
function instance(template: SVGSVGElement): SVGSVGElement {
  const svg = template.cloneNode(true) as SVGSVGElement
  const prefix = `dn-diagram-${++counter}`
  const base = template.id
  const ids = new Map<string, string>()
  const elements = [svg, ...svg.querySelectorAll('*')]
  for (const el of elements) {
    if (!el.id) continue
    let id = ids.get(el.id)
    if (!id) {
      const rest = base && el.id.startsWith(base) ? el.id.slice(base.length) : `-${el.id}`
      id = `${prefix}-${ids.size}${rest.replace(/[^\w-]/g, '_').slice(0, 80)}`
      ids.set(el.id, id)
    }
    el.id = id
  }
  const swap = (ref: string) => ids.get(ref) ?? ref
  for (const el of elements) {
    for (const attr of el.attributes) {
      const v = attr.value
      if ((attr.localName === 'href') && v.startsWith('#')) attr.value = `#${swap(v.slice(1))}`
      else if (attr.name === 'aria-labelledby' || attr.name === 'aria-describedby') attr.value = v.split(/\s+/).map(swap).join(' ')
      else if (v.includes('url(')) attr.value = v.replace(/url\(\s*#([^)\s]+)\s*\)/g, (_m, ref: string) => `url(#${swap(ref)})`)
    }
  }
  const width = svg.viewBox?.baseVal?.width
  svg.removeAttribute('height')
  if (width) svg.setAttribute('width', String(Math.ceil(width)))
  else svg.removeAttribute('width')
  return svg
}

const templates = new Map<string, Promise<Diagram>>()
let queue: Promise<unknown> = Promise.resolve()

/** The diagram for Mermaid source, rendered once per source and queued (one at a time). */
export async function renderDiagram(source: string): Promise<Diagram> {
  let p = templates.get(source)
  if (!p) {
    p = queue.then(() => render(source))
    queue = p.catch(() => undefined)
    if (templates.size > 50) templates.delete(templates.keys().next().value!)
    templates.set(source, p)
  }
  const d = await p
  return 'svg' in d ? { svg: instance(d.svg) } : d
}
