// The lines between the three columns: where rows go and how the lines bend.
// Pure geometry; components/Wires.svelte measures the page and draws.

const n = (v: number) => Math.round(v * 10) / 10

/**
 * A line from (x, y) to the height Y and on to x1: level, down or up a lane
 * at X with round corners, level again.
 */
export function bend(x: number, y: number, X: number, Y: number, x1: number, radius = 9): string {
  if (Math.abs(Y - y) < 1) return `M${n(x)} ${n(Y)}H${n(x1)}`
  const d = Math.sign(Y - y)
  const q = Math.min(radius, Math.abs(Y - y) / 2)
  return (
    `M${n(x)} ${n(y)}H${n(X - q)}Q${n(X)} ${n(y)} ${n(X)} ${n(y + d * q)}` +
    `V${n(Y - d * q)}Q${n(X)} ${n(Y)} ${n(X + q)} ${n(Y)}H${n(x1)}`
  )
}

/** Up to this far beside its row a line runs straight instead of making a small step. */
const LEVEL = 12

/**
 * Where the lines of the place at p begin: at the height of the nearest row
 * they lead to when that is close by, so that one runs straight. Still beside
 * the same line of text.
 */
export function level(p: number, rows: readonly number[]): number {
  const nearest = rows.reduce((best, y) => (Math.abs(y - p) < Math.abs(best - p) ? y : best), Infinity)
  return Math.abs(nearest - p) <= LEVEL ? nearest : p
}

/** Lines of text stand a little closer than rows; rows may move together this much to stay beside them. */
const CLOSER = 6

/**
 * Places rows next to what they belong to: each as close to its wanted
 * height as possible, in order, without overlapping and between min and max.
 * Heights are the middles of the rows' first lines; sizes how much room each
 * row takes; rows that belong to lines of text right below each other stand
 * as close as those. Null when they do not all fit.
 */
export function spread(wanted: readonly number[], sizes: readonly number[], min: number, max: number): number[] | null {
  const room = (i: number) => {
    const apart = wanted[i + 1]! - wanted[i]!
    return apart >= sizes[i]! - CLOSER ? Math.min(sizes[i]!, apart) : sizes[i]!
  }
  let needed = 0
  for (let i = 0; i + 1 < wanted.length; i++) needed += room(i)
  if (needed > max - min) return null
  const ys = wanted.map((y) => Math.min(Math.max(y, min), max))
  for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i]!, ys[i - 1]! + room(i - 1))
  for (let i = ys.length - 1; i >= 0; i--) {
    ys[i] = Math.min(ys[i]!, i === ys.length - 1 ? max : ys[i + 1]! - room(i))
  }
  return ys
}

/** The wall between two columns at x, open where lines cross it. */
export function wall(x: number, height: number, crossings: readonly number[], half = 12): string {
  let y = 0
  let d = ''
  for (const c of [...crossings].sort((a, b) => a - b)) {
    if (c + half <= 0 || c - half >= height) continue
    if (c - half > y) d += `M${n(x)} ${n(y)}V${n(c - half)}`
    y = Math.max(y, c + half)
  }
  if (y < height) d += `M${n(x)} ${n(y)}V${n(height)}`
  return d
}
