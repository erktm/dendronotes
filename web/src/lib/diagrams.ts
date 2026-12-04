// Mermaid code blocks (```mermaid) shown as diagrams: in the reading view,
// embedded notes and public links (fillDiagrams) and in the live preview
// (drawDiagram). Mermaid is large, so lib/mermaid.ts loads with the first
// diagram shown; until then, and when the code has an error, the code shows.

import type { Diagram } from './mermaid'
import { strings } from './strings'

/** Whether a code block's info string asks for a diagram. */
export const isDiagramInfo = (info: string): boolean => info.trim().split(/\s/, 1)[0]?.toLowerCase() === 'mermaid'

/**
 * Draws the diagram for source into figure. Returns false (and shows the
 * error) when the code has an error.
 */
export async function drawDiagram(figure: HTMLElement, source: string): Promise<boolean> {
  let diagram: Diagram
  try {
    const { renderDiagram } = await import('./mermaid')
    diagram = await renderDiagram(source)
  } catch {
    // Mermaid did not load (the app was updated meanwhile, or the connection is gone).
    diagram = { error: '' }
  }
  if ('svg' in diagram) {
    diagram.svg.setAttribute('role', 'img')
    diagram.svg.setAttribute('aria-label', strings.reading.diagram)
    figure.replaceChildren(diagram.svg)
    figure.classList.remove('failed')
    return true
  }
  const message = document.createElement('p')
  message.className = 'dn-diagram-error'
  message.textContent = diagram.error ? strings.reading.diagramError(diagram.error) : strings.reading.diagramFailed
  figure.replaceChildren(message)
  figure.classList.add('failed')
  return false
}

/** Turns the Mermaid code blocks below root into diagrams, once each. */
export function fillDiagrams(root: ParentNode): void {
  for (const code of root.querySelectorAll<HTMLElement>('pre > code.language-mermaid:not([data-diagram])')) {
    code.dataset.diagram = ''
    const pre = code.parentElement!
    const figure = document.createElement('figure')
    figure.className = 'dn-diagram'
    // Scrolling to a source line finds the diagram, not the hidden code.
    if (code.dataset.sourceLine) figure.dataset.sourceLine = code.dataset.sourceLine
    pre.after(figure)
    void drawDiagram(figure, code.textContent ?? '').then((ok) => {
      // The code stays visible above the error message.
      pre.hidden = ok
    })
  }
}
