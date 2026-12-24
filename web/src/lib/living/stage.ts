// Runs a world on a canvas: sizes, colors, the mouse and the time. It stops
// while the page is hidden, comes to rest after a while without anybody, and
// shows a single still picture with reduced motion.
import { mix, type Colors, type RGB, type Stage, type World } from './world'

/** Seconds without mouse or keys until it rests. */
const REST = 120
/** Frames per second at most; screens with 120 show every other one. */
const FPS = 60
/** Seconds between two answers to writing, to opened notes and to saving. */
const TYPED = 1.1
const OPENED = 4
const SAVED = 20
/** Milliseconds it waits after the last scrolling on touch screens. */
const HOLD = 160
/** Milliseconds a frame may take on average before it is drawn less sharp. */
const BUDGET = 6

export interface Run {
  /** The person is here: wakes a world at rest. */
  touch(): void
  /** Something scrolls: under a finger that gets all the power. */
  scrolled(): void
  move(x: number, y: number): void
  leave(): void
  typed(x: number, y: number): void
  opened(): void
  saved(): void
  stop(): void
}

let probe: CanvasRenderingContext2D | null = null
/** Any CSS color as numbers; the browser knows how to read it. */
function rgb(color: string): RGB {
  probe ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
  if (!probe) return [128, 128, 128]
  probe.fillStyle = color
  probe.fillRect(0, 0, 1, 1)
  const [r = 0, g = 0, b = 0] = probe.getImageData(0, 0, 1, 1).data
  return [r, g, b]
}

export function run(canvas: HTMLCanvasElement, world: World): Run {
  const ctx = canvas.getContext('2d')
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const finger = matchMedia('(pointer: coarse)')
  const stage: Stage = {
    w: 0,
    h: 0,
    colors: { bg: [0, 0, 0], a: [0, 0, 0], b: [0, 0, 0], c: [0, 0, 0] },
    pointer: { x: -1e4, y: -1e4, here: 0 },
  }
  let sharp = Math.min(window.devicePixelRatio || 1, 2)
  let frame = 0
  let last = 0
  let t = 0
  let quiet = 0
  let look = 0
  let held = 0
  let cost = 0
  /** The real mouse. */
  const mouse = { x: 0, y: 0, over: false }
  let used = ''
  /** The colors it takes on. */
  let wanted: Colors = stage.colors
  /** 1 while it moves, on the way to 0 as it comes to rest. */
  let pace = 1
  let typedAt = -TYPED
  let openedAt = 0
  let savedAt = -SAVED

  function dress() {
    const css = getComputedStyle(canvas)
    const found = ['--bg', '--live-a', '--live-b', '--live-c'].map((v) => css.getPropertyValue(v).trim())
    if (found.join() !== used) {
      used = found.join()
      const [bg, a, b, c] = found.map(rgb)
      wanted = { bg: bg!, a: a!, b: b!, c: c! }
    }
  }
  /** Goes on toward the wanted colors; 1 takes them on at once. */
  function tint(part: number) {
    const { bg, a, b, c } = stage.colors
    stage.colors = { bg: mix(bg, wanted.bg, part), a: mix(a, wanted.a, part), b: mix(b, wanted.b, part), c: mix(c, wanted.c, part) }
  }

  function fit() {
    canvas.width = Math.max(Math.ceil(stage.w * sharp), 1)
    canvas.height = Math.max(Math.ceil(stage.h * sharp), 1)
  }

  function draw(dt: number) {
    if (!ctx) return
    t += dt
    const p = stage.pointer
    if (mouse.over && p.here < 0.02) Object.assign(p, { x: mouse.x, y: mouse.y })
    p.here += ((mouse.over ? 1 : 0) - p.here) * Math.min(dt * 1.2, 1)
    p.x += (mouse.x - p.x) * Math.min(dt * 2, 1)
    p.y += (mouse.y - p.y) * Math.min(dt * 2, 1)
    ctx.setTransform(sharp, 0, 0, sharp, 0, 0)
    ctx.clearRect(0, 0, stage.w, stage.h)
    world.frame(ctx, stage, t, dt)
  }

  /** One picture for those who want no motion. */
  function picture() {
    tint(1)
    draw(0)
  }

  function size() {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return sleep()
    if (w === stage.w && h === stage.h) return wake()
    const first = !stage.w
    stage.w = w
    stage.h = h
    fit()
    dress()
    if (first) tint(1)
    world.begin(stage)
    if (still.matches) return picture()
    draw(0)
    wake()
  }

  function loop(now: number) {
    frame = requestAnimationFrame(loop)
    // With room to spare: no frame of a screen that itself shows 60 may be lost.
    if (now - last < 1000 / FPS - 4) return
    const dt = Math.min((now - last) / 1000, 0.05)
    last = now
    if (now < held) return
    quiet += dt
    look -= dt
    if (look <= 0) {
      look = 0.25
      dress()
    }
    tint(Math.min(dt * 5, 1))
    if (cost > BUDGET && sharp > 0.8) {
      sharp *= 0.75
      cost = 0
      fit()
    }
    pace += ((quiet > REST ? 0 : 1) - pace) * Math.min(dt * 1.5, 1)
    const before = performance.now()
    draw(dt * pace)
    cost += (performance.now() - before - cost) * 0.02
    if (pace < 0.01) sleep()
  }
  function sleep() {
    cancelAnimationFrame(frame)
    frame = 0
  }
  function wake() {
    quiet = 0
    if (frame || document.hidden || still.matches || !canvas.clientWidth) return
    last = performance.now()
    frame = requestAnimationFrame(loop)
  }

  const onhide = () => (document.hidden ? sleep() : wake())
  const oncalm = () => {
    if (!still.matches) return wake()
    sleep()
    if (stage.w) picture()
  }
  // Without motion only new colors draw a new picture.
  const calm = setInterval(() => {
    if (!still.matches || document.hidden || !stage.w) return
    const before = used
    dress()
    if (used === before) return
    tint(1)
    draw(0)
  }, 1000)
  const sizes = new ResizeObserver(size)
  sizes.observe(canvas)
  document.addEventListener('visibilitychange', onhide)
  still.addEventListener('change', oncalm)
  size()

  return {
    touch: wake,
    scrolled() {
      wake()
      if (finger.matches) held = performance.now() + HOLD
    },
    move(x, y) {
      Object.assign(mouse, { x, y, over: true })
      wake()
    },
    leave() {
      mouse.over = false
    },
    typed(x, y) {
      wake()
      if (still.matches || !stage.w || t - typedAt < TYPED) return
      typedAt = t
      world.typed?.(x, y, stage)
    },
    opened() {
      wake()
      if (still.matches || !stage.w || t - openedAt < OPENED) return
      openedAt = t
      world.opened?.(stage)
    },
    saved() {
      // Notes are saved all the time while somebody writes: answered now and then.
      if (still.matches || !stage.w || t - savedAt < SAVED) return
      savedAt = t
      world.saved?.(stage)
    },
    stop() {
      sleep()
      clearInterval(calm)
      sizes.disconnect()
      document.removeEventListener('visibilitychange', onhide)
      still.removeEventListener('change', oncalm)
    },
  }
}
