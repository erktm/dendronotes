// A line of a note as it reads: for lists that show where something is
// mentioned, without the Markdown around it.

import { snippetParts, type SnippetPart } from './snippet'
import { parseSynapses, synapseLabel, type SynapseRef } from './synapses'

/** What starts a line: quotes, a list item with its checkbox, a heading. */
const START = /^\s*(?:>\s*)*(?:(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)?(?:#{1,6}\s+)?/
/** Marks around words that only say how they look. */
const LOOKS = /\*\*|__|~~|==|`/g
/** A row of a table, its outer lines, and the lines between its cells. */
const ROW = /^\s*\||\|\s*$/
const EDGES = /^\s*\|\s*|\s*\|\s*$/g
const CELLS = /\s*(?:\|\s*)+/g

/**
 * Splits the line into parts to show as text: synapses by their label, those
 * chosen by mark (and the matches a snippet brings along) marked.
 */
export function contextParts(line: string, mark: (ref: SynapseRef) => boolean = () => false): SnippetPart[] {
  const out: SnippetPart[] = []
  const add = (text: string, marked: boolean) => {
    if (text) out.push({ text, mark: marked })
  }
  const row = ROW.test(line)
  const plain = (text: string) => (row ? text.replace(CELLS, ', ') : text).replace(LOOKS, '')
  for (const part of snippetParts(row ? line.replace(EDGES, '') : line.replace(START, ''))) {
    if (part.mark) {
      add(part.text, true)
      continue
    }
    let at = 0
    for (const ref of parseSynapses(part.text).sort((a, b) => a.from - b.from)) {
      if (ref.from < at) continue
      add(plain(part.text.slice(at, ref.from)), false)
      add(synapseLabel(ref), mark(ref))
      at = ref.to
    }
    add(plain(part.text.slice(at)), false)
  }
  return out
}
