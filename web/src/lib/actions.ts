// Svelte actions. Styles are set through the CSSOM (element.style), which
// the strict Content-Security-Policy allows – inline style attributes are not.

/** Sets CSS custom properties (or other style properties) on an element. */
export function cssVars(node: ElementCSSInlineStyle, vars: Record<string, string | number>) {
  const apply = (v: Record<string, string | number>) => {
    for (const [key, value] of Object.entries(v)) node.style.setProperty(key, String(value))
  }
  apply(vars)
  return { update: apply }
}

/** Keeps --mx and --my where the mouse is in the element (styles/living.css). */
export function mousePlace(node: HTMLElement) {
  let frame = 0
  const onmove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      const r = node.getBoundingClientRect()
      node.style.setProperty('--mx', `${Math.round(e.clientX - r.left)}px`)
      node.style.setProperty('--my', `${Math.round(e.clientY - r.top)}px`)
    })
  }
  node.addEventListener('pointermove', onmove, { passive: true })
  return {
    destroy() {
      cancelAnimationFrame(frame)
      node.removeEventListener('pointermove', onmove)
    },
  }
}

/**
 * Keeps data-touch on the page while it is used with a finger. Then nothing
 * shows the ring of the keyboard (styles/base.css): on iPhones the button a
 * dialog focuses when it opens would look chosen. The first key brings it back.
 */
export function followTouch(root: HTMLElement = document.documentElement): () => void {
  const listen = new AbortController()
  const options = { capture: true, passive: true, signal: listen.signal }
  addEventListener('pointerdown', (e) => root.toggleAttribute('data-touch', e.pointerType === 'touch'), options)
  addEventListener('keydown', () => root.removeAttribute('data-touch'), options)
  return () => listen.abort()
}

/**
 * Takes the focus out of the text before a finger opens a dialog over it.
 * Closing gives the focus back to where it was, and in a text that would
 * bring up the keyboard of the phone. With a mouse the focus stays.
 */
export function leaveText(root: HTMLElement = document.documentElement): void {
  const at = root.ownerDocument.activeElement
  if (root.hasAttribute('data-touch') && at instanceof HTMLElement) at.blur()
}

/** Milliseconds a finger rests for the menu, and how far it may move meanwhile. */
const PRESS = 500
const WOBBLE = 8

/**
 * A finger resting on an element opens its menu, like a right-click. iPhones
 * send no contextmenu event of their own; where the browser does, it counts once.
 */
export function longPress(node: HTMLElement) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let from = { x: 0, y: 0 }
  let pressed = false
  const stop = () => {
    clearTimeout(timer)
    timer = undefined
  }
  const onpointerdown = (e: PointerEvent) => {
    stop()
    pressed = false
    if (e.pointerType !== 'touch' || !e.isPrimary) return
    from = { x: e.clientX, y: e.clientY }
    timer = setTimeout(() => {
      timer = undefined
      pressed = true
      node.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: from.x, clientY: from.y }))
    }, PRESS)
  }
  const onpointermove = (e: PointerEvent) => {
    if (timer !== undefined && Math.hypot(e.clientX - from.x, e.clientY - from.y) > WOBBLE) stop()
  }
  const oncontextmenu = (e: MouseEvent) => {
    stop()
    if (!e.isTrusted || !pressed) return
    e.preventDefault()
    e.stopPropagation()
  }
  // Lifting the finger is no click on what lies below the menu.
  const onclick = (e: MouseEvent) => {
    if (!pressed) return
    pressed = false
    e.preventDefault()
    e.stopImmediatePropagation()
  }
  const listen = new AbortController()
  const { signal } = listen
  node.addEventListener('pointerdown', onpointerdown, { passive: true, signal })
  node.addEventListener('pointermove', onpointermove, { passive: true, signal })
  // The browser takes over for scrolling, or the finger is gone.
  for (const end of ['pointerup', 'pointercancel'] as const) node.addEventListener(end, stop, { signal })
  node.addEventListener('contextmenu', oncontextmenu, { capture: true, signal })
  node.addEventListener('click', onclick, { capture: true, signal })
  return {
    destroy() {
      stop()
      listen.abort()
    },
  }
}

/** Focuses (and optionally selects) an element when it is mounted. */
export function focusOnMount(node: HTMLElement, select = false) {
  queueMicrotask(() => {
    node.focus()
    if (select && node instanceof HTMLInputElement) node.select()
  })
}

/**
 * Closes a modal <dialog> on a click outside its box (on the backdrop), like
 * Escape does. The click must also start outside, so selecting text inside
 * and letting go outside keeps the dialog open.
 */
export function closeOnBackdrop(node: HTMLDialogElement) {
  const outside = (e: MouseEvent) => {
    if (e.target !== node) return false
    const r = node.getBoundingClientRect()
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
  }
  let startedOutside = false
  const onpointerdown = (e: PointerEvent) => {
    startedOutside = outside(e)
  }
  const onclick = (e: MouseEvent) => {
    if (startedOutside && outside(e)) node.close()
    startedOutside = false
  }
  node.addEventListener('pointerdown', onpointerdown)
  node.addEventListener('click', onclick)
  return {
    destroy() {
      node.removeEventListener('pointerdown', onpointerdown)
      node.removeEventListener('click', onclick)
    },
  }
}
