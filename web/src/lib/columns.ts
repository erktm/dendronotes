// The columns beside the open view: how wide they are, and which of the lists
// of a note are put away. Everyone's own choice, kept in the browser.

export type Side = 'left' | 'right'
/** What leads to a note, where it leads, and what leads to a drawing. */
export type List = 'in' | 'out' | 'drawing'

export interface Columns {
  /** Widths chosen by hand; null follows the window. */
  left: number | null
  right: number | null
  /** The lists that are shown. */
  in: boolean
  out: boolean
  drawing: boolean
}

/** A drawing needs the room more than the list of notes that show it. */
export const FRESH: Columns = { left: null, right: null, in: true, out: true, drawing: false }

/** Names stay readable down to here … */
export const NARROWEST = 160
/** … and pulled further than this, a list closes. */
const CLOSES = 110
/** From this much room on the columns start a little wider. */
const ROOMY = 1280

/** The width a column has until someone moves it. */
export function usualWidth(side: Side, room: number): number {
  return (side === 'left' ? 240 : 280) + (room >= ROOMY ? 40 : 0)
}

/** The view in the middle keeps the larger part, beside one column or two. */
export function widest(room: number, both: boolean): number {
  return Math.max(NARROWEST, Math.floor(room * (both ? 0.3 : 0.45)))
}

/** The width of a column in a window with this much room for all of them. */
export function columnWidth(chosen: number | null, side: Side, room: number, both: boolean): number {
  return Math.round(Math.min(Math.max(chosen ?? usualWidth(side, room), NARROWEST), widest(room, both)))
}

/** A column pulled to this width; null when that puts it away. */
export function pulledTo(width: number, side: Side, room: number, both: boolean, mayClose: boolean): number | null {
  return mayClose && width < CLOSES ? null : columnWidth(width, side, room, both)
}

/** Reads what the browser kept; anything odd falls back to the start. */
export function readColumns(raw: string | null): Columns {
  let kept: Record<string, unknown> = {}
  try {
    const value: unknown = JSON.parse(raw ?? '{}')
    if (value && typeof value === 'object') kept = value as Record<string, unknown>
  } catch {
    // not ours: start fresh
  }
  const width = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)
  const flag = (k: List) => (typeof kept[k] === 'boolean' ? (kept[k] as boolean) : FRESH[k])
  return { left: width(kept.left), right: width(kept.right), in: flag('in'), out: flag('out'), drawing: flag('drawing') }
}
