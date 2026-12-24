// Looking at a drawing: which part of it a window shows, and how large.
// Pure geometry for components/DrawingLightbox.svelte.

import type { Box } from './geometry'

/** What is in the middle of the window (in the drawing's units), and the pixels per unit. */
export interface Look {
  x: number
  y: number
  z: number
}

export interface Size {
  w: number
  h: number
}

/** A small drawing grows to fill the window, but not beyond this. */
const LARGEST = 4
/** How much closer a click goes, and the closest look. */
const CLOSER = 2.5
const CLOSEST = 10

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/** The whole drawing, as large as the window allows. */
export function whole(box: Box, win: Size): Look {
  const z = Math.min(win.w / Math.max(box.w, 1), win.h / Math.max(box.h, 1), LARGEST)
  return { x: box.x + box.w / 2, y: box.y + box.h / 2, z: Math.max(z, 0.01) }
}

/** Never smaller than whole, and never past the edges of the drawing. */
export function keep(look: Look, box: Box, win: Size): Look {
  const all = whole(box, win)
  const z = clamp(look.z, all.z, Math.max(CLOSEST, all.z * CLOSER))
  const along = (at: number, from: number, size: number, room: number) =>
    size * z <= room ? from + size / 2 : clamp(at, from + room / z / 2, from + size - room / z / 2)
  return { x: along(look.x, box.x, box.w, win.w), y: along(look.y, box.y, box.h, win.h), z }
}

/** The drawing's point below a place in the window (from its top left corner). */
export function pointAt(look: Look, win: Size, px: number, py: number): [number, number] {
  return [look.x + (px - win.w / 2) / look.z, look.y + (py - win.h / 2) / look.z]
}

/** Closer or further away; what is below the place stays below it. */
export function zoom(look: Look, box: Box, win: Size, px: number, py: number, factor: number): Look {
  const [x, y] = pointAt(look, win, px, py)
  const { z } = keep({ ...look, z: look.z * factor }, box, win)
  return keep({ x: x - (px - win.w / 2) / z, y: y - (py - win.h / 2) / z, z }, box, win)
}

/** Moves the drawing by pixels. */
export function shift(look: Look, box: Box, win: Size, dx: number, dy: number): Look {
  return keep({ ...look, x: look.x - dx / look.z, y: look.y - dy / look.z }, box, win)
}

/** Something is closer than the whole drawing. */
export const isCloser = (look: Look, box: Box, win: Size) => look.z > whole(box, win).z * 1.01

/** What a click at a place does: a closer look there (at least at its natural size), or back to the whole. */
export function toggle(look: Look, box: Box, win: Size, px: number, py: number): Look {
  if (isCloser(look, box, win)) return whole(box, win)
  return zoom(look, box, win, px, py, Math.max(CLOSER, 1 / look.z))
}

/** The part of the drawing the window shows, as a viewBox. */
export function viewBox(look: Look, win: Size): string {
  const w = win.w / look.z
  const h = win.h / look.z
  return [look.x - w / 2, look.y - h / 2, w, h].map((v) => +v.toFixed(3)).join(' ')
}
