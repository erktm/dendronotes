// What lives quietly behind the app and answers what the person does
// (growth.ts is what grows there, stage.ts runs it, components/Living.svelte
// puts it on the page). It draws only with the colors it is given, on top of
// each other or in between: they are chosen so that every text stays readable
// on them (palettes.test.ts).

export type RGB = readonly [number, number, number]

export interface Colors {
  /** The page. */
  bg: RGB
  /** Twigs, trunk and synapses. */
  a: RGB
  b: RGB
  c: RGB
}

/** Where the mouse is felt: it follows the real one slowly, so nothing jumps after it. */
export interface Pointer {
  x: number
  y: number
  /** How much it is felt, 0 to 1; 0 when it is not over the app. */
  here: number
}

export interface Stage {
  w: number
  h: number
  colors: Colors
  pointer: Pointer
}

export interface World {
  /** Begins, also when the window changes its size. */
  begin(stage: Stage): void
  /** Moves on by dt seconds and draws; t counts the seconds since the beginning. */
  frame(ctx: CanvasRenderingContext2D, stage: Stage, t: number, dt: number): void
  /** Somebody writes here (about once a second, not for every key). */
  typed?(x: number, y: number, stage: Stage): void
  /** Another note opened. What lives here stays; it may notice. */
  opened?(stage: Stage): void
  /** The note was saved. */
  saved?(stage: Stage): void
}

export const TAU = Math.PI * 2
export const clamp = (v: number, min: number, max: number) => (v < min ? min : v > max ? max : v)
export const between = (a: number, b: number, random: () => number = Math.random) => a + (b - a) * random()
export const ease = (t: number) => t * t * (3 - 2 * t)

export const mix = (x: RGB, y: RGB, t: number): RGB => [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]

/** A color for the canvas. */
export const paint = ([r, g, b]: RGB, alpha = 1) =>
  `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${Math.round(clamp(alpha, 0, 1) * 1000) / 1000})`

/** A smooth, never repeating wave between -1 and 1. */
export const drift = (t: number, seed: number) =>
  (Math.sin(t + seed * 7.1) + Math.sin(t * 0.63 + seed * 13.7) + Math.sin(t * 1.71 + seed * 3.3) * 0.5) / 2.5
