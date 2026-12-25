// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { followTouch, leaveText, longPress } from './actions'

describe('followTouch', () => {
  it('knows a finger from the mouse, and the first key ends it', () => {
    const root = document.createElement('div')
    const stop = followTouch(root)
    const down = (pointerType: string) => window.dispatchEvent(Object.assign(new MouseEvent('pointerdown'), { pointerType }))
    down('touch')
    expect(root.hasAttribute('data-touch')).toBe(true)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }))
    expect(root.hasAttribute('data-touch')).toBe(false)
    down('touch')
    down('mouse')
    expect(root.hasAttribute('data-touch')).toBe(false)
    stop()
    down('touch')
    expect(root.hasAttribute('data-touch')).toBe(false)
  })
})

describe('leaveText', () => {
  it('takes the focus out of a text for a finger, not for the mouse', () => {
    const root = document.documentElement
    const text = document.body.appendChild(document.createElement('textarea'))
    text.focus()
    leaveText()
    expect(document.activeElement).toBe(text)
    root.setAttribute('data-touch', '')
    leaveText()
    expect(document.activeElement).toBe(document.body)
    root.removeAttribute('data-touch')
    text.remove()
  })
})

describe('longPress', () => {
  let node: HTMLButtonElement
  let menus: [number, number][]
  let clicks: number
  let action: ReturnType<typeof longPress>

  beforeEach(() => {
    vi.useFakeTimers()
    node = document.body.appendChild(document.createElement('button'))
    menus = []
    clicks = 0
    action = longPress(node)
    node.addEventListener('contextmenu', (e) => menus.push([e.clientX, e.clientY]))
    node.addEventListener('click', () => clicks++)
  })
  afterEach(() => {
    action.destroy()
    node.remove()
    vi.useRealTimers()
  })

  /** jsdom knows no pointer events: a mouse event with what they have in addition. */
  const pointer = (type: string, x = 20, y = 30, pointerType = 'touch') =>
    node.dispatchEvent(Object.assign(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true }), { pointerType, isPrimary: true }))

  it('opens the menu under a finger that rests, and lifting it is no click', () => {
    pointer('pointerdown')
    vi.advanceTimersByTime(499)
    expect(menus).toEqual([])
    vi.advanceTimersByTime(1)
    expect(menus).toEqual([[20, 30]])
    pointer('pointerup')
    node.click()
    expect(clicks).toBe(0)
    // The next tap counts again.
    pointer('pointerdown')
    pointer('pointerup')
    node.click()
    expect(clicks).toBe(1)
  })

  it('leaves taps, scrolling and the mouse alone', () => {
    pointer('pointerdown')
    pointer('pointerup')
    vi.advanceTimersByTime(1000)
    pointer('pointerdown')
    pointer('pointermove', 20, 42)
    vi.advanceTimersByTime(1000)
    pointer('pointerdown')
    pointer('pointercancel')
    vi.advanceTimersByTime(1000)
    pointer('pointerdown', 20, 30, 'mouse')
    vi.advanceTimersByTime(1000)
    expect(menus).toEqual([])
  })

  it('bears a finger that trembles', () => {
    pointer('pointerdown')
    pointer('pointermove', 23, 33)
    vi.advanceTimersByTime(500)
    expect(menus.length).toBe(1)
  })

  it('forgets a resting finger when the element goes', () => {
    pointer('pointerdown')
    action.destroy()
    vi.advanceTimersByTime(1000)
    expect(menus).toEqual([])
  })
})
