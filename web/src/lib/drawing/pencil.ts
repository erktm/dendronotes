// The pencil at the corner of a drawing in a note: a click on the drawing
// shows it large, the pencil opens it for editing.

import { iconPath } from '../../components/Icon.svelte'
import { strings } from '../strings'

/** Not from ./dom, which would bring the drawing code into the main bundle. */
const SVG_NS = 'http://www.w3.org/2000/svg'

export function pencil(edit: () => void): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'drawing-edit'
  button.title = strings.drawing.edit
  button.setAttribute('aria-label', strings.drawing.edit)
  const svg = document.createElementNS(SVG_NS, 'svg')
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: '16', height: '16', 'aria-hidden': 'true' })) svg.setAttribute(k, v)
  const path = document.createElementNS(SVG_NS, 'path')
  path.setAttribute('d', iconPath('pencil'))
  svg.append(path)
  button.append(svg)
  button.addEventListener('click', (e) => {
    e.preventDefault()
    e.stopPropagation()
    edit()
  })
  return button
}
