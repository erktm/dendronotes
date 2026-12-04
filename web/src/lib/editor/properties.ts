// The properties form in the editor. The front matter lines are replaced by
// the form (a block widget), or, when shown as YAML or when they cannot be
// read as a form, stay text with the form's header above them. The form
// changes the note through this view (see frontmatter.ts), so editing
// together, undo and history work as for typing.

import type { Input } from '@lezer/common'
import { tags } from '@lezer/highlight'
import type { BlockContext, Line, MarkdownConfig } from '@lezer/markdown'
import { EditorSelection, EditorState, StateEffect, StateField, type Extension, type Range, type Text, type TransactionSpec } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView, WidgetType } from '@codemirror/view'
import { findFrontMatter, readFrontMatter, type FrontMatter } from '../frontmatter'

export interface PropertiesHost {
  /** Draws the form into target; returns how to remove it again. */
  mount(target: HTMLElement): () => void
  /** The document's front matter changed (null: it has none). */
  changed(fm: FrontMatter | null): void
}

/** Shows the front matter as YAML (true) or as the form. */
export const setPropertiesText = StateEffect.define<boolean>()
/** Opens (or closes) the form for a first property in a note without front matter. */
export const setPropertiesAdding = StateEffect.define<boolean>()

// --- Syntax -------------------------------------------------------------------

/**
 * Lezer Markdown extension: front matter at the start of a note is one
 * FrontMatter block, so it is never read as a horizontal rule and a heading.
 */
export const FrontMatterSyntax: MarkdownConfig = {
  defineNodes: [{ name: 'FrontMatter', block: true }, { name: 'FrontMatterMark', style: tags.processingInstruction }],
  parseBlock: [
    {
      name: 'FrontMatter',
      before: 'HorizontalRule',
      parse(cx: BlockContext, line: Line): boolean {
        if (cx.lineStart !== 0 || cx.depth > 0 || line.text.replace(/[ \t\r]+$/, '') !== '---') return false
        // The block context keeps its input to itself; without it, no front matter.
        const input = (cx as unknown as { input?: Input }).input
        if (!input) return false
        const range = findFrontMatter(input.read(0, input.length))
        if (!range) return false
        const marks = [cx.elt('FrontMatterMark', 0, line.text.length)]
        while (cx.nextLine()) {
          if (cx.lineStart >= range.yamlTo) {
            marks.push(cx.elt('FrontMatterMark', cx.lineStart, cx.lineStart + line.text.length))
            cx.nextLine()
            break
          }
        }
        cx.addElement(cx.elt('FrontMatter', 0, cx.prevLineEnd(), marks))
        return true
      },
    },
  ],
}

// --- State ----------------------------------------------------------------------

const DELIMITER = /^(---|\.\.\.)[ \t\r]*$/
const cache = new WeakMap<Text, FrontMatter | null>()

/** The front matter of a document, read from its first lines only. */
export function frontMatterOf(doc: Text): FrontMatter | null {
  let fm = cache.get(doc)
  if (fm !== undefined) return fm
  fm = null
  if (doc.lines > 1 && /^---[ \t\r]*$/.test(doc.line(1).text)) {
    for (let n = 2; n <= doc.lines; n++) {
      if (!DELIMITER.test(doc.line(n).text)) continue
      fm = readFrontMatter(doc.sliceString(0, n < doc.lines ? doc.line(n + 1).from : doc.length))
      break
    }
  }
  cache.set(doc, fm)
  return fm
}

interface PropertiesState {
  fm: FrontMatter | null
  /** Shown as YAML. */
  text: boolean
  /** The form for a first property is open (no front matter yet). */
  adding: boolean
  deco: DecorationSet
}

/** The form replaces the front matter lines. */
const formShown = (s: Pick<PropertiesState, 'fm' | 'text'>, fm = s.fm): fm is FrontMatter =>
  !!fm && fm.properties !== null && !s.text

/** The end of the closing line (before its line break, if it has one). */
const closingEnd = (fm: FrontMatter, doc: Text) => (fm.to > 0 && doc.sliceString(fm.to - 1, fm.to) === '\n' ? fm.to - 1 : fm.to)

class FormWidget extends WidgetType {
  constructor(readonly host: PropertiesHost) {
    super()
  }

  // One form per editor: it keeps its state (and the focus) while the front matter changes.
  override eq(other: FormWidget): boolean {
    return other.host === this.host
  }

  toDOM(view: EditorView): HTMLElement {
    const el = document.createElement('div')
    el.className = 'cm-properties'
    const unmount = this.host.mount(el)
    // The form changes its height by itself; the editor measures again.
    const resize = new ResizeObserver(() => view.requestMeasure())
    resize.observe(el)
    mounted.set(el, () => {
      resize.disconnect()
      unmount()
    })
    return el
  }

  override destroy(dom: HTMLElement): void {
    mounted.get(dom)?.()
    mounted.delete(dom)
  }

  // The form handles its own keys and clicks.
  override ignoreEvent(): boolean {
    return true
  }
}

const mounted = new WeakMap<HTMLElement, () => void>()
const frontMatterLine = Decoration.line({ class: 'cm-frontmatter' })

function decorations(s: Omit<PropertiesState, 'deco'>, doc: Text, widget: FormWidget): DecorationSet {
  if (formShown(s)) {
    return Decoration.set(Decoration.replace({ widget, block: true }).range(0, closingEnd(s.fm!, doc)))
  }
  const ranges: Range<Decoration>[] = []
  if (s.fm || s.adding) ranges.push(Decoration.widget({ widget, block: true, side: -1 }).range(0))
  if (s.fm) {
    for (let pos = 0; pos < s.fm.to; ) {
      const line = doc.lineAt(pos)
      ranges.push(frontMatterLine.range(line.from))
      pos = line.to + 1
    }
  }
  return Decoration.set(ranges, true)
}

/**
 * Keeps the text below the form from eating into the front matter: a
 * deletion with nothing selected stops at the form, the cursor never rests
 * on the hidden lines, and typing right after a closing line without a line
 * break starts a new line.
 */
function guard(field: StateField<PropertiesState>) {
  return EditorState.transactionFilter.of((tr) => {
    const before = tr.startState.field(field, false)
    if (!before) return tr
    let text = before.text
    for (const e of tr.effects) if (e.is(setPropertiesText)) text = e.value
    const was = formShown(before) ? before.fm : null
    if (was && tr.docChanged && tr.isUserEvent('delete') && tr.startState.selection.ranges.every((r) => r.empty)) {
      let hits = false
      tr.changes.iterChangedRanges((fromA) => {
        if (fromA < was.to) hits = true
      })
      if (hits) return []
    }
    const specs: TransactionSpec[] = []
    if (was && tr.docChanged && tr.isUserEvent('input') && closingEnd(was, tr.startState.doc) === was.to) {
      let at = false
      tr.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
        if (fromA === was.to && toA === was.to && !inserted.sliceString(0, 1).startsWith('\n')) at = true
      })
      if (at) specs.push({ changes: { from: was.to, insert: '\n' }, sequential: true })
    }
    const after = tr.docChanged ? frontMatterOf(tr.newDoc) : before.fm
    if (formShown({ fm: after, text }) && !specs.length) {
      const sel = tr.newSelection
      const to = Math.min(after!.to, tr.newDoc.length)
      if (sel.ranges.some((r) => r.empty && r.head < to)) {
        const ranges = sel.ranges.map((r) => (r.empty && r.head < to ? EditorSelection.cursor(to) : r))
        specs.push({ selection: EditorSelection.create(ranges, sel.mainIndex), sequential: true })
      }
    }
    return specs.length ? [tr, ...specs] : tr
  })
}

/** The properties form above the text; the host draws it and applies its changes. */
export function properties(host: PropertiesHost, text: boolean): Extension {
  const widget = new FormWidget(host)
  const field = StateField.define<PropertiesState>({
    create(state) {
      const s = { fm: frontMatterOf(state.doc), text, adding: false }
      return { ...s, deco: decorations(s, state.doc, widget) }
    },
    update(value, tr) {
      let { fm, text: asText, adding } = value
      for (const e of tr.effects) {
        if (e.is(setPropertiesText)) asText = e.value
        if (e.is(setPropertiesAdding)) adding = e.value
      }
      if (tr.docChanged && (!fm || tr.changes.touchesRange(0, fm.to))) fm = frontMatterOf(tr.newDoc)
      if (fm !== value.fm || asText !== value.text || adding !== value.adding) {
        const s = { fm, text: asText, adding }
        return { ...s, deco: decorations(s, tr.newDoc, widget) }
      }
      return tr.docChanged ? { ...value, deco: value.deco.map(tr.changes) } : value
    },
    provide: (f) => EditorView.decorations.from(f, (v) => v.deco),
  })
  // The host follows the front matter (also from the first state on).
  let last: FrontMatter | null | undefined
  const notify = EditorView.updateListener.of((u) => {
    const fm = u.state.field(field).fm
    if (fm !== last) {
      last = fm
      host.changed(fm)
    }
  })
  return [field, guard(field), notify]
}
