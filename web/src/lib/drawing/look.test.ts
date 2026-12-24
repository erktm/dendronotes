import { describe, expect, it } from 'vitest'
import { isCloser, keep, pointAt, shift, toggle, viewBox, whole, zoom } from './look'

const box = { x: 100, y: 50, w: 800, h: 400 }
const win = { w: 1600, h: 900 }
const phone = { w: 390, h: 700 }

describe('looking at a drawing', () => {
  it('shows all of it as large as the window allows', () => {
    expect(whole(box, win)).toEqual({ x: 500, y: 250, z: 2 })
    expect(whole(box, phone).z).toBeCloseTo(390 / 800)
    expect(whole({ x: 0, y: 0, w: 40, h: 20 }, win).z).toBe(4)
  })
  it('keeps what is below the pointer there', () => {
    const near = zoom(whole(box, win), box, win, 900, 500, 2)
    const [x, y] = pointAt(whole(box, win), win, 900, 500)
    const [nx, ny] = pointAt(near, win, 900, 500)
    expect([nx, ny]).toEqual([expect.closeTo(x), expect.closeTo(y)])
  })
  it('never gets smaller than whole or past the edges', () => {
    expect(zoom(whole(box, win), box, win, 10, 10, 0.2)).toEqual(whole(box, win))
    const near = keep({ x: -5000, y: 9000, z: 4 }, box, win)
    expect(pointAt(near, win, 0, 0)[0]).toBeCloseTo(box.x)
    expect(pointAt(near, win, win.w, win.h)[1]).toBeCloseTo(box.y + box.h)
    expect(shift(whole(box, win), box, win, 300, -200)).toEqual(whole(box, win))
  })
  it('goes closer with a click and back with the next', () => {
    const near = toggle(whole(box, phone), box, phone, 300, 350)
    expect(near.z).toBeGreaterThanOrEqual(1)
    expect(isCloser(near, box, phone)).toBe(true)
    expect(toggle(near, box, phone, 10, 10)).toEqual(whole(box, phone))
  })
  it('turns into a viewBox', () => {
    expect(viewBox(whole(box, win), win)).toBe('100 25 800 450')
  })
})
