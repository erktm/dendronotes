<script lang="ts">
  // A drawing of a note as a large picture: it fills the window, nothing
  // around it but its name and the way out. A click looks closer, dragging
  // moves it, the wheel or two fingers zoom; a click beside it closes.
  import Icon from './Icon.svelte'
  import { leaveText } from '../lib/actions'
  import { app } from '../lib/state/app.svelte'
  import { versionedFileURL } from '../lib/files'
  import { loadScene, sceneSVG } from '../lib/drawing/embed'
  import { isCloser, pointAt, shift, toggle, viewBox, whole, zoom, type Look } from '../lib/drawing/look'
  import { drawingTitle } from '../lib/drawing/paths'
  import type { Box } from '../lib/drawing/geometry'
  import { strings } from '../lib/strings'

  let { path }: { path: string } = $props()

  const t = strings.drawing
  const name = $derived(drawingTitle(path))
  const version = $derived(app.entries.find((e) => e.path === path)?.mtime)

  let dialog = $state<HTMLDialogElement>()
  let stage = $state<HTMLDivElement>()
  let svg = $state.raw<SVGSVGElement | null>(null)
  let box = $state.raw<Box | null>(null)
  /** The file has no scene: its plain picture shows. */
  let plain = $state(false)
  let win = $state.raw({ w: 0, h: 0 })
  let look = $state.raw<Look | null>(null)
  const closer = $derived(!!look && !!box && isCloser(look, box, win))

  $effect(() => {
    if (!dialog || dialog.open) return
    leaveText()
    dialog.showModal()
  })

  // Drawn again when someone changes it meanwhile.
  $effect(() => {
    const [p, v] = [path, version]
    let gone = false
    void loadScene(p, v).then((scene) => {
      if (gone) return
      plain = !scene
      if (!scene) return
      const drawn = sceneSVG(scene, t.label(drawingTitle(p)))
      const [x, y, w, h] = drawn.getAttribute('viewBox')!.split(' ').map(Number) as [number, number, number, number]
      drawn.removeAttribute('width')
      svg = drawn
      box = { x, y, w, h }
    })
    return () => (gone = true)
  })
  $effect(() => {
    if (stage && svg) stage.replaceChildren(svg)
  })

  // The window's size; the whole drawing stays whole when it changes.
  $effect(() => {
    if (!stage) return
    const el = stage
    const watch = new ResizeObserver(() => {
      const near = closer
      win = { w: el.clientWidth, h: el.clientHeight }
      if (box) look = near && look ? shift(look, box, win, 0, 0) : whole(box, win)
    })
    watch.observe(el)
    return () => watch.disconnect()
  })
  $effect(() => {
    if (box && win.w && !look) look = whole(box, win)
  })
  $effect(() => {
    if (svg && look && win.w) svg.setAttribute('viewBox', viewBox(look, win))
  })

  let frame = 0
  /** Glides to another look (at once for people who want no movement). */
  function glide(to: Look) {
    cancelAnimationFrame(frame)
    const from = look
    if (!from || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      look = to
      return
    }
    const start = performance.now()
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / 220)
      const e = 1 - (1 - p) ** 3
      // Even steps in size look even; the place follows the size.
      const z = from.z * (to.z / from.z) ** e
      const k = to.z === from.z ? e : (1 / from.z - 1 / z) / (1 / from.z - 1 / to.z)
      look = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, z }
      if (p < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
  }
  $effect(() => () => cancelAnimationFrame(frame))

  const place = (x: number, y: number): [number, number] => {
    const r = stage!.getBoundingClientRect()
    return [x - r.left, y - r.top]
  }

  $effect(() => {
    if (!stage) return
    const el = stage
    const onwheel = (e: WheelEvent) => {
      e.preventDefault()
      if (!look || !box) return
      cancelAnimationFrame(frame)
      // Pinching on a trackpad comes as a wheel with Ctrl, in small steps.
      const lines = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1
      look = zoom(look, box, win, ...place(e.clientX, e.clientY), Math.exp(-e.deltaY * lines * (e.ctrlKey ? 0.01 : 0.002)))
    }
    el.addEventListener('wheel', onwheel, { passive: false })
    return () => el.removeEventListener('wheel', onwheel)
  })

  // One finger or the mouse moves, two fingers zoom.
  const fingers = new Map<number, [number, number]>()
  let moved = $state(false)
  let down = $state(false)

  const middle = () => {
    const all = [...fingers.values()]
    const x = all.reduce((sum, f) => sum + f[0], 0) / all.length
    const y = all.reduce((sum, f) => sum + f[1], 0) / all.length
    return { x, y, spread: Math.hypot(all[0]![0] - all.at(-1)![0], all[0]![1] - all.at(-1)![1]) }
  }
  let startedAt: [number, number] = [0, 0]

  function onpointerdown(e: PointerEvent) {
    if (e.button !== 0) return
    cancelAnimationFrame(frame)
    stage?.setPointerCapture(e.pointerId)
    if (fingers.size === 0) {
      moved = false
      startedAt = [e.clientX, e.clientY]
    } else moved = true
    fingers.set(e.pointerId, [e.clientX, e.clientY])
    down = true
  }
  function onpointermove(e: PointerEvent) {
    if (!fingers.has(e.pointerId)) return
    const before = middle()
    if (!moved && Math.hypot(e.clientX - startedAt[0], e.clientY - startedAt[1]) < 5) return
    moved = true
    fingers.set(e.pointerId, [e.clientX, e.clientY])
    if (!look || !box) return
    const now = middle()
    const next = shift(look, box, win, now.x - before.x, now.y - before.y)
    look = before.spread && now.spread ? zoom(next, box, win, ...place(now.x, now.y), now.spread / before.spread) : next
  }
  function onpointerup(e: PointerEvent) {
    if (!fingers.delete(e.pointerId)) return
    down = fingers.size > 0
    if (moved || e.type === 'pointercancel') return
    if (!look || !box) {
      dialog?.close()
      return
    }
    const at = place(e.clientX, e.clientY)
    const [x, y] = pointAt(look, win, ...at)
    if (x < box.x || y < box.y || x > box.x + box.w || y > box.y + box.h) dialog?.close()
    else glide(toggle(look, box, win, ...at))
  }

  const STEP = 80
  function onkeydown(e: KeyboardEvent) {
    if (!look || !box || e.metaKey || e.ctrlKey || e.altKey) return
    const by = { ArrowLeft: [STEP, 0], ArrowRight: [-STEP, 0], ArrowUp: [0, STEP], ArrowDown: [0, -STEP] }[e.key]
    if (by) look = shift(look, box, win, by[0]!, by[1]!)
    else if (e.key === '+' || e.key === '=') glide(zoom(look, box, win, win.w / 2, win.h / 2, 1.5))
    else if (e.key === '-') glide(zoom(look, box, win, win.w / 2, win.h / 2, 1 / 1.5))
    else if (e.key === '0') glide(whole(box, win))
    else return
    e.preventDefault()
  }

  function open() {
    // The path is gone with the picture.
    const drawing = path
    app.hideLarge()
    void app.navigate(drawing)
  }
</script>

<!-- The rim around the stage closes like the rest beside the drawing. -->
<dialog bind:this={dialog} aria-label={t.label(name)} onclose={() => app.hideLarge()} onclick={(e) => e.target === dialog && dialog?.close()} {onkeydown}>
  <header>
    <h2>{name}</h2>
    <button type="button" title={app.can.write ? t.edit : t.open} aria-label={app.can.write ? t.edit : t.open} onclick={open}>
      <Icon name={app.can.write ? 'pencil' : 'external'} size={18} />
    </button>
    <!-- svelte-ignore a11y_autofocus -->
    <button type="button" autofocus title={t.closeViewer} aria-label={t.closeViewer} onclick={() => dialog?.close()}>
      <Icon name="close" size={20} />
    </button>
  </header>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="stage" class:closer class:down bind:this={stage} {onpointerdown} {onpointermove} {onpointerup} onpointercancel={onpointerup}>
    {#if plain}<img src={versionedFileURL(path, version)} alt={t.label(name)} draggable="false" />{/if}
  </div>
</dialog>

<style>
  dialog {
    width: 100vw;
    max-width: none;
    height: 100dvh;
    max-height: none;
    margin: 0;
    padding: 0;
    overflow: hidden;
    border: 0;
    background: var(--bg);
    color: var(--text);
  }
  dialog[open] {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    animation: appear 0.16s ease-out;
  }
  /* Safari shows it below its address bar, where the dialog does not reach. */
  dialog::backdrop {
    background: var(--bg);
  }
  @keyframes appear {
    from {
      opacity: 0;
    }
  }
  header {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 10px 14px 10px 24px;
  }
  h2 {
    flex: 1;
    min-width: 0;
    margin: 0;
    overflow: hidden;
    font-size: var(--row-text);
    font-weight: 600;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  button {
    display: grid;
    flex: none;
    place-items: center;
    width: 36px;
    height: 36px;
    padding: 0;
    border: 0;
    border-radius: var(--pill);
    background: transparent;
    color: var(--text);
    cursor: pointer;
  }
  @media (hover: hover) {
    button:hover {
      background: var(--bg-hover);
    }
  }
  .stage {
    min-height: 0;
    margin: 0 24px 24px;
    cursor: zoom-in;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
  }
  .stage.closer {
    cursor: grab;
  }
  .stage.closer.down {
    cursor: grabbing;
  }
  .stage :global(svg),
  .stage img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
    pointer-events: none;
  }
  @media (max-width: 760px) {
    header {
      padding: 8px 8px 8px 16px;
    }
    button {
      width: 44px;
      height: 44px;
    }
    .stage {
      margin: 0 12px 12px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    dialog[open] {
      animation: none;
    }
  }
</style>
