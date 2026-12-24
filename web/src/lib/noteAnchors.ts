// Where the title and the synapses of the open note are on the screen, in
// the editor and in the reading view, for the lines between the columns
// (components/Wires.svelte). Heights are middles of lines, in the window.

import type { EditorView } from '@codemirror/view'

export interface TitleBox {
  left: number
  right: number
  y: number
  /** How far the text is scrolled. */
  scrolled: number
}

/** The middle of a title's first line. */
const firstLine = (r: DOMRect, el: Element): number => {
  const line = parseFloat(getComputedStyle(el).lineHeight)
  return r.top + (Number.isFinite(line) ? Math.min(line, r.height) : r.height) / 2
}

/** The title in the reading view. */
export function readingTitle(root: ParentNode): TitleBox | null {
  const el = root.querySelector<HTMLElement>('.note-title.in-reading .note-title-text')
  const scroller = el?.closest<HTMLElement>('.scroll')
  if (!el || !scroller) return null
  const r = el.getBoundingClientRect()
  return { left: r.left, right: r.right, y: firstLine(r, el), scrolled: scroller.scrollTop }
}

/** The title above the text of the editor. */
export function editorTitle(view: EditorView): TitleBox | null {
  const el = view.contentDOM.querySelector<HTMLElement>('.cm-note-title .note-title-text')
  const content = view.contentDOM.getBoundingClientRect()
  if (content.width === 0) return null
  const style = getComputedStyle(view.contentDOM)
  const left = content.left + parseFloat(style.paddingLeft)
  const right = content.right - parseFloat(style.paddingRight)
  const scrolled = view.scrollDOM.scrollTop
  // Scrolled far away the title is not in the page; it stood at the top.
  const y = el ? firstLine(el.getBoundingClientRect(), el) : view.documentTop + 20
  return { left, right, y, scrolled }
}

/** The height of a place in the text; estimated outside the drawn part. */
export function editorHeight(view: EditorView, pos: number): number {
  const at = Math.min(pos, view.state.doc.length)
  const { from, to } = view.viewport
  if (at >= from && at <= to) {
    const c = view.coordsAtPos(at, -1)
    if (c) return (c.top + c.bottom) / 2
  }
  const block = view.lineBlockAt(at)
  return view.documentTop + block.top + Math.min(block.height, 26) / 2
}

/** The heights of the synapses in the reading view by where they lead. */
export function readingHeights(root: ParentNode, keyOf: (target: string, markdown: boolean) => string): Map<string, number[]> {
  const out = new Map<string, number[]>()
  for (const a of root.querySelectorAll<HTMLElement>('.reading a[data-synapse]')) {
    // Synapses inside an embedded note are that note's.
    if (a.closest('.embed-body')) continue
    // Broken over two lines it leaves where it ends, as in the editor.
    const r = [...a.getClientRects()].at(-1)
    if (!r) continue
    const key = keyOf(a.dataset.synapse ?? '', a.dataset.markdown === 'true')
    out.set(key, [...(out.get(key) ?? []), r.top + r.height / 2])
  }
  return out
}
