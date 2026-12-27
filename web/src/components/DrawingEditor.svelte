<script lang="ts" module>
  // The look of the next element, kept across drawings in this tab.
  import { DEFAULT_STYLE, type Style } from '../lib/drawing/style'
  let lastStyle: Style = { ...DEFAULT_STYLE }
  // Copied elements, also from one drawing into another.
  import type { Element as DrawingElement, FileData } from '../lib/drawing/scene'
  let clipboard: { elements: DrawingElement[]; files: Record<string, FileData> } | null = null
</script>

<script lang="ts">
  // The drawing editor: a canvas of SVG built from the scene (lib/drawing),
  // tools in a capsule at the bottom, properties in a card on the right that comes
  // when there is something to set. Pointer events work for mouse, pen and touch;
  // two fingers move and zoom the canvas.
  import { onDestroy, onMount, tick } from 'svelte'
  import Icon, { type IconName } from './Icon.svelte'
  import EmptyState from './EmptyState.svelte'
  import AttachmentView from './AttachmentView.svelte'
  import DrawingProps from './DrawingProps.svelte'
  import IconLibrary from './IconLibrary.svelte'
  import { DrawingDoc } from '../lib/drawing/doc.svelte'
  import { SceneLayer, measureText } from '../lib/drawing/dom'
  import { newFrame, newIcon, newImage, newLine, newPen, newShape, newText } from '../lib/drawing/create'
  import { type Box, type Pt, angleGap, boxFrom, center, dist, grow, heading, normAngle, round, simplify, snap, turnPt } from '../lib/drawing/geometry'
  import {
    ALL_HANDLES,
    CORNERS,
    type Handle,
    type LineHandle,
    bendAt,
    bindTargetAt,
    elementsIn,
    handlePoint,
    hitAll,
    hitTest,
    lineHandleAt,
    lineHandles,
    onLineLabel,
    resizeBox,
    shapeAt,
  } from '../lib/drawing/hit'
  import { directionAt, follow, isLevel, moveSegment, nearestAlong } from '../lib/drawing/path'
  import { LINE_HEIGHT, frameTitleArea, labelAngle, labelArea, labelCenter, labelTop, lineLabelBox, rotation, textBox, turnOf } from '../lib/drawing/render'
  import {
    type AlignTo,
    type Element as SceneElement,
    type LinearEl,
    type Order,
    type Scene,
    type ShapeType,
    add,
    align,
    anchorOf,
    angleOf,
    bindingAt,
    bounds,
    copies,
    distribute,
    enclose,
    endPoint,
    find,
    fit,
    group,
    groupAt,
    hasText,
    isBox,
    isFrame,
    isLinear,
    isShape,
    isShapeType,
    isTurnable,
    move,
    newId,
    outermost,
    remove,
    reorder,
    replace,
    route,
    sceneBounds,
    trace,
    setAngle,
    setLocked,
    settle,
    turn,
    ungroup,
    unitOf,
    unitsOf,
    withContents,
  } from '../lib/drawing/scene'
  import { keysOf, restyle, styleOf, type StyleKey } from '../lib/drawing/style'
  import { drawingTitle } from '../lib/drawing/paths'
  import { app } from '../lib/state/app.svelte'
  import { layout } from '../lib/state/layout.svelte'
  import { cssVars, focusOnMount } from '../lib/actions'
  import { errorMessage } from '../lib/errors'
  import { ApiError } from '../lib/api/client'
  import { strings } from '../lib/strings'
  import { basename } from '../lib/paths'
  import ContextMenu, { type MenuItem } from './ContextMenu.svelte'
  import { pngBlob, saveFile, svgBlob } from '../lib/drawing/export'

  let {
    path,
    readonly,
    ondone,
  }: {
    path: string
    readonly: boolean
    ondone: () => void
  } = $props()

  type Tool = 'select' | 'hand' | ShapeType | 'line' | 'arrow' | 'pen' | 'text' | 'frame'

  const GRID = 20
  /** Handle size on screen. */
  const HANDLE = 10
  /** Pieces of a line shorter than this on screen get no handle in their middle. */
  const MIN_PIECE = 3 * HANDLE
  /** How far above the selection its turning handle sits, on screen. */
  const TURN_GAP = 26
  /** Turning, an angle this close to a right angle (or the way a line runs) settles on it. */
  const TURN_MAGNET = 3
  const s = strings.drawing
  const measure = measureText()
  // svelte-ignore state_referenced_locally
  const doc = new DrawingDoc(path)

  let tool = $state<Tool>('select')
  let selected = $state.raw<ReadonlySet<string>>(new Set())
  let style = $state<Style>({ ...lastStyle })
  let grid = $state(readGrid())
  let iconsOpen = $state(false)
  // The shapes beyond the first three sit in a group that opens below its button.
  const MORE_SHAPES = ['triangle', 'hexagon', 'parallelogram', 'cylinder', 'star', 'cloud'] as const satisfies readonly ShapeType[]
  type MoreShape = (typeof MORE_SHAPES)[number]
  const isMoreShape = (t: Tool): t is MoreShape => (MORE_SHAPES as readonly string[]).includes(t)
  let shapesOpen = $state(false)
  let moreShape = $state<MoreShape>('triangle')
  /** The properties were opened with nothing selected: they stay then … */
  let propsPinned = $state(false)
  /** … or put away: they stay away. */
  let propsAway = $state(false)
  let pan = $state({ x: 40, y: 40 })
  let zoom = $state(1)
  let marquee = $state.raw<Box | null>(null)
  let bindHint = $state<string | null>(null)
  /** Where the pointer is with the line tools, before a line is drawn (to show where it would dock). */
  let hover = $state.raw<Pt | null>(null)
  /** The line whose ends are being placed: where they dock shows. */
  let dockLine = $state<string | null>(null)
  /** The frame a drag would drop the moved elements into. */
  let frameHint = $state<string | null>(null)
  /** While turning: the angle, shown by the pointer. */
  let turnHint = $state.raw<{ p: Pt; angle: number } | null>(null)
  /** The group entered with a double-click: clicks pick what lies in it, one level deeper. */
  let scope = $state<string | null>(null)
  let canvasMenu = $state<{ x: number; y: number; items: MenuItem[] } | null>(null)
  let spaceDown = $state(false)
  let panning = $state(false)
  let editing = $state.raw<{ id: string; before: Scene; created: boolean } | null>(null)
  let editText = $state('')

  let stage = $state<HTMLDivElement>()
  let svg = $state<SVGSVGElement>()
  let layerEl = $state<SVGGElement>()
  let layer: SceneLayer | null = null

  const mayEdit = $derived(!readonly && app.can.write)
  const name = $derived(drawingTitle(path))

  // --- How to show the drawing in a note ------------------------------------

  /** Embed syntax inside the help text, shown as code. */
  const EMBED_SAMPLE = /(!\[\[[^\]\s]*(?:\]\])?)/
  let embedOpen = $state(false)
  let embedWrap = $state<HTMLElement>()
  /** The embed to write: the file name, or the path when the name is not unique. */
  const embedCode = $derived.by(() => {
    const file = basename(path)
    const same = app.filePaths.filter((p) => basename(p).toLowerCase() === file.toLowerCase()).length
    return `![[${same <= 1 ? file : path}]]`
  })

  // --- Download -------------------------------------------------------------

  let downloadMenu = $state<{ x: number; y: number; items: MenuItem[] } | null>(null)

  function openDownload(e: MouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    downloadMenu = {
      x: r.left,
      y: r.bottom + 4,
      items: [
        { label: s.downloadSVG, icon: 'drawing', action: () => saveFile(svgBlob(doc.scene), basename(path)) },
        { label: s.downloadPNG, icon: 'image', action: () => void downloadPNG() },
      ],
    }
  }

  /** A picture as the app shows the drawing now: light or dark. */
  async function downloadPNG() {
    const theme = document.documentElement.dataset.theme
    const dark = theme === 'dark' || (theme !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches)
    try {
      saveFile(await pngBlob(doc.scene, dark ? 'dark' : 'light'), `${name}.png`)
    } catch {
      app.toast(s.downloadFailed)
    }
  }

  async function copyEmbed() {
    try {
      await navigator.clipboard.writeText(embedCode)
      app.toast(s.embed.copied, 'info')
    } catch {
      app.toast(s.embed.copyFailed)
    }
  }

  // --- Saved settings of this browser -------------------------------------

  function readGrid(): boolean {
    try {
      return localStorage.getItem('dendronotes.drawing.grid') === '1'
    } catch {
      return false
    }
  }

  function setGrid(on: boolean) {
    grid = on
    try {
      localStorage.setItem('dendronotes.drawing.grid', on ? '1' : '0')
    } catch {
      // Only for this visit then.
    }
  }

  $effect(() => {
    lastStyle = { ...style }
  })

  // --- Loading, rendering, saving -------------------------------------------

  onMount(() => {
    void doc.load().then(async () => {
      await tick()
      // Only viewing: as large as fits; editing: never larger than it is.
      fitView(readonly ? 3 : 1)
    })
    // Text is measured again once the fonts are there.
    void document.fonts?.ready.then(() => layer?.refresh(shownScene))
  })

  onDestroy(() => doc.close())

  $effect(() => {
    if (layerEl && !layer) layer = new SceneLayer(layerEl, measure)
    layer?.render(shownScene)
  })

  // Changes saved elsewhere arrive through the tree.
  let lastMtime: number | undefined
  $effect(() => {
    const mtime = app.entries.find((e) => e.path === path)?.mtime
    if (lastMtime !== undefined && mtime !== lastMtime) void doc.changedElsewhere()
    lastMtime = mtime
  })

  const scene = $derived(doc.scene)
  /** What is drawn: while text is edited, the text box shows it instead. */
  const shownScene = $derived.by(() => {
    if (!editing) return doc.scene
    const el = find(doc.scene, editing.id)
    return el && hasText(el) ? replace(doc.scene, { ...el, text: '' }) : doc.scene
  })

  function done() {
    void doc.flush()
    ondone()
  }

  // --- Selection ----------------------------------------------------------

  const selection = $derived(scene.elements.filter((e) => selected.has(e.id)))
  const single = $derived(selection.length === 1 ? selection[0]! : null)
  /** The selection in the parts picked as one (groups, single elements), leaving out what lies in selected frames. */
  const units = $derived(unitsOf(scene, new Set(outermost(scene, selected)), scope))
  const anyLocked = $derived(selection.some((e) => e.locked))
  const lockedCount = $derived(scene.elements.filter((e) => e.locked).length)
  /** Something selected is a group (at the level of the entered group). */
  const grouped = $derived(selection.some((e) => groupAt(e, scope) !== null))
  /** The box handles resize: a single shape, text or picture by itself, else the selection's bounds. */
  const selBox = $derived<Box | null>(
    single && isBox(single) ? { x: single.x, y: single.y, w: single.w, h: single.h } : selection.length ? sceneBounds(scene, selected) : null,
  )
  const handles = $derived<readonly Handle[]>(
    !mayEdit || !selBox || (single && isLinear(single)) || anyLocked ? [] : single?.type === 'text' || selection.length > 1 ? CORNERS : ALL_HANDLES,
  )
  /** How far a single shape, text or picture is turned: its frame and handles turn with it. */
  const selAngle = $derived(single ? angleOf(single) : 0)
  /** p in the frame of the selection box (turned back with a single turned element). */
  const inFrame = (p: Pt): Pt => (selAngle && selBox ? turnPt(p, center(selBox), -selAngle) : p)
  /** The selection can be turned: no single line (its label turns instead), no frames, nothing locked. */
  const turnable = $derived(mayEdit && !!selBox && selection.length > 0 && !anyLocked && !(single && isLinear(single)) && !selection.some(isFrame))
  /** What the angle in the panel sets: shapes, text and pictures, the labels of lines. */
  const angleTargets = $derived(mayEdit && !anyLocked ? selection.filter((e) => isTurnable(e) || (isLinear(e) && e.text.trim() !== '')) : [])
  const shownAngle = $derived.by(() => {
    const first = angleTargets[0]
    if (!first) return null
    return isLinear(first) ? labelAngle(first) : angleOf(first)
  })

  // Drop ids that are gone (undo, someone else's version), and a group that ended.
  $effect(() => {
    if ([...selected].some((id) => !find(scene, id))) selected = new Set([...selected].filter((id) => find(scene, id)))
    if (scope && !scene.elements.some((e) => e.groups?.includes(scope!))) scope = null
  })

  /** The ids picked together with el: its group where a group is entered, the unlocked ones only. */
  function unit(el: DrawingElement): string[] {
    return unitOf(scene, el, scope).filter((id) => !find(scene, id)?.locked)
  }

  const panelKeys = $derived.by((): ReadonlySet<StyleKey> => {
    if (selection.length) return new Set(selection.flatMap(keysOf))
    if (isShapeType(tool)) return new Set(keysOf(newShape(tool, { x: 0, y: 0, w: 0, h: 0 }, style)))
    if (tool === 'frame') return new Set(keysOf(newFrame({ x: 0, y: 0, w: 0, h: 0 }, style)))
    const probe: Record<string, StyleKey[]> = {
      line: ['stroke', 'width', 'dash', 'path', 'font', 'size'],
      arrow: ['stroke', 'width', 'dash', 'startHead', 'endHead', 'path', 'font', 'size'],
      pen: ['stroke', 'width'],
      text: ['stroke', 'font', 'size', 'align'],
    }
    return new Set(probe[tool] ?? [])
  })
  /** There is something to set: for what is selected, or for what the tool draws next. */
  const hasProps = $derived(selection.length > 0 || panelKeys.size > 0)
  // On a phone they take room from the canvas, so they only come when asked for.
  const propsShown = $derived(mayEdit && !iconsOpen && (propsPinned || (hasProps && !propsAway && !layout.phone)))

  function toggleProps() {
    if (propsShown) {
      propsPinned = false
      propsAway = hasProps
    } else {
      iconsOpen = false
      propsAway = false
      propsPinned = layout.phone || !hasProps
    }
  }

  const panelStyle = $derived<Style>(single || selection[0] ? { ...style, ...styleOf(selection[0]!) } : style)

  function setStyle(patch: Partial<Style>) {
    style = { ...style, ...patch }
    if (!mayEdit || selection.length === 0) return
    doc.commit(replace(scene, ...selection.map((el) => restyle(el, patch, measure))))
  }

  /** Turns the shapes, text and pictures selected (each around its middle) and the labels of the lines selected. */
  function setTurn(deg: number | ((now: number) => number)) {
    if (!angleTargets.length) return
    const ids = new Set(angleTargets.map((e) => e.id))
    doc.commit(settle(setAngle(scene, ids, deg), ids))
  }

  function setOrder(order: Order) {
    if (mayEdit && selected.size) doc.commit(reorder(scene, selected, order))
  }

  /** The selected elements and what lies in the selected frames, in stacking order. */
  function selectedWithContents() {
    const all = withContents(scene, selected)
    return scene.elements.filter((e) => all.has(e.id))
  }

  /** Adds copies; they join the frames they land in, and are selected. */
  function addCopies(base: Scene, made: DrawingElement[]) {
    const ids = made.map((e) => e.id)
    const next = settle(add(base, ...made), ids)
    doc.commit(next)
    selected = new Set(outermost(next, new Set(ids)))
  }

  function duplicate() {
    if (!mayEdit || !selection.length) return
    addCopies(scene, copies(selectedWithContents(), 20, scene))
  }

  /** Removes the selection, with what lies in selected frames. */
  function deleteSelection() {
    if (!mayEdit || !selected.size) return
    doc.commit(remove(scene, withContents(scene, selected)))
    selected = new Set()
  }

  // --- Arranging: align, distribute, groups, locks, frames ------------------

  function alignTo(to: AlignTo) {
    if (mayEdit && units.length >= 2) doc.commit(align(scene, units, to))
  }

  function distributeAlong(axis: 'x' | 'y') {
    if (mayEdit && units.length >= 3) doc.commit(distribute(scene, units, axis))
  }

  function groupSelection() {
    if (!mayEdit || units.length < 2) return
    doc.commit(group(scene, new Set(units.flat()), scope))
  }

  function ungroupSelection() {
    if (!mayEdit) return
    doc.commit(ungroup(scene, selected, scope))
  }

  /** Locks the selection, or unlocks it when all of it is locked. */
  function toggleLock() {
    if (!mayEdit || !selection.length) return
    doc.commit(setLocked(scene, selected, !selection.every((e) => e.locked)))
  }

  /** Unlocks ids (a locked element found by a right-click) and selects them. */
  function unlock(ids: ReadonlySet<string>) {
    if (!mayEdit) return
    doc.commit(setLocked(scene, ids, false))
    selected = ids
  }

  function unlockAll() {
    unlock(new Set(scene.elements.filter((e) => e.locked).map((e) => e.id)))
  }

  /** Puts the selection into a new frame around it, and lets its title be written. */
  function frameSelection() {
    const b = mayEdit && selection.length ? sceneBounds(scene, selected) : null
    if (!b) return
    const pad = 20
    const title = style.size * LINE_HEIGHT + 8
    const el = newFrame({ x: b.x - pad, y: b.y - pad - title, w: b.w + 2 * pad, h: b.h + 2 * pad + title }, style)
    doc.commit(enclose(add(scene, el), el.id))
    selected = new Set([el.id])
    startEditing(el.id)
  }

  /** Removes a frame; what lay in it stays where it is. */
  function removeFrame() {
    if (!mayEdit || !single || !isFrame(single)) return
    const inside = scene.elements.filter((e) => e.frame === single.id).map((e) => e.id)
    doc.commit(remove(scene, new Set([single.id])))
    selected = new Set(inside)
  }

  function setSketchy(on: boolean) {
    if (mayEdit) doc.commit({ ...scene, sketchy: on })
  }

  // --- View: pan and zoom -------------------------------------------------

  function stageRect(): DOMRect {
    return stage!.getBoundingClientRect()
  }

  function toScene(clientX: number, clientY: number): Pt {
    const r = stageRect()
    return [(clientX - r.left - pan.x) / zoom, (clientY - r.top - pan.y) / zoom]
  }

  function zoomAt(sx: number, sy: number, z: number) {
    fitted = 0
    const next = Math.min(8, Math.max(0.1, z))
    pan = { x: sx - ((sx - pan.x) * next) / zoom, y: sy - ((sy - pan.y) * next) / zoom }
    zoom = next
  }

  function zoomBy(factor: number) {
    const r = stageRect()
    zoomAt(r.width / 2, r.height / 2, zoom * factor)
  }

  /** Shows the whole drawing (not larger than maxZoom). */
  let toolbar: HTMLElement | undefined = $state()

  /** The largest zoom it was fitted with, until someone moves or changes something. */
  let fitted = 0
  /** Room for the properties beside the drawing, with the gap to the edge. */
  const PROPS_ROOM = 232

  function fitView(maxZoom = 2) {
    if (!stage) return
    fitted = maxZoom
    const r = stageRect()
    const b = sceneBounds(scene)
    if (!b) {
      zoom = 1
      pan = { x: 40, y: 40 }
      return
    }
    // The tools float over the bottom of the canvas; the drawing stays above them.
    const height = r.height - (toolbar ? Math.max(0, r.bottom - toolbar.getBoundingClientRect().top) : 0)
    // And beside the properties, so that they cover nothing when they come.
    const width = r.width - (mayEdit && !propsAway && !layout.phone ? PROPS_ROOM : 0)
    const z = Math.min(maxZoom, Math.max(0.1, Math.min((width - 80) / Math.max(b.w, 1), (height - 80) / Math.max(b.h, 1))))
    zoom = z
    // In the middle, or as far to the left as that takes.
    const left = Math.max(40, Math.min((r.width - b.w * z) / 2, width - 40 - b.w * z))
    pan = { x: left - b.x * z, y: height / 2 - (b.y + b.h / 2) * z }
  }

  // When the canvas gets larger or smaller (a column goes, the full screen), a
  // drawing that was fitted is fitted again; otherwise its middle stays.
  let size = { w: 0, h: 0 }
  let wasFull = false

  function allInView(): boolean {
    const b = sceneBounds(scene)
    if (!b) return false
    const [x, y] = [b.x * zoom + pan.x, b.y * zoom + pan.y]
    return x >= 0 && y >= 0 && x + b.w * zoom <= size.w && y + b.h * zoom <= size.h
  }

  function resized() {
    // It reports once more when the canvas itself goes.
    if (!stage) return
    const r = stageRect()
    if (r.width === size.w && r.height === size.h) return
    const before = size
    const turned = layout.full !== wasFull
    const refit = fitted || (turned && allInView() ? 2 : 0)
    size = { w: r.width, h: r.height }
    if (!before.w || !r.width || doc.status !== 'ready') return
    wasFull = layout.full
    if (gesture || editing) return
    if (refit) {
      fitView(layout.full ? Math.max(refit, 2) : refit)
      fitted = refit
    } else {
      pan = { x: pan.x + (r.width - before.w) / 2, y: pan.y + (r.height - before.h) / 2 }
    }
  }

  onMount(() => {
    if (!stage) return
    const watch = new ResizeObserver(resized)
    watch.observe(stage)
    return () => watch.disconnect()
  })

  onMount(() => {
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = stageRect()
      if (e.ctrlKey || e.metaKey) zoomAt(e.clientX - r.left, e.clientY - r.top, zoom * Math.exp(-e.deltaY * 0.01))
      else {
        fitted = 0
        pan = { x: pan.x - e.deltaX, y: pan.y - e.deltaY }
      }
    }
    stage?.addEventListener('wheel', onWheel, { passive: false })
    return () => stage?.removeEventListener('wheel', onWheel)
  })

  // --- Gestures -----------------------------------------------------------

  type Gesture =
    | { kind: 'pan'; sx: number; sy: number; x: number; y: number }
    | { kind: 'move'; start: Pt; before: Scene; base: Scene; ids: ReadonlySet<string>; box: Box; moved: boolean; next?: string[] }
    | { kind: 'resize'; handle: Handle; frame: Box; before: Scene; ids: ReadonlySet<string> }
    | { kind: 'turn'; pivot: Pt; from: number; base: number; before: Scene; ids: ReadonlySet<string>; line?: LinearEl }
    | { kind: 'end'; which: 0 | 1; el: LinearEl; before: Scene }
    | { kind: 'point'; el: LinearEl; index: number; start: Pt; before: Scene; moved: boolean; next?: string[] }
    | { kind: 'segment'; el: LinearEl; route: Pt[]; index: number; start: Pt; before: Scene; moved: boolean; next?: string[] }
    | { kind: 'label'; el: LinearEl; center: Pt; start: Pt; before: Scene; moved: boolean; next?: string[] }
    | { kind: 'shape'; type: ShapeType | 'frame'; id: string; start: Pt; before: Scene }
    | { kind: 'line'; el: LinearEl; before: Scene; exclude: ReadonlySet<string> }
    | { kind: 'pen'; points: Pt[]; id: string; before: Scene }
    | { kind: 'marquee'; start: Pt; base: ReadonlySet<string> }
    | { kind: 'pinch'; d: number; mid: Pt; zoom: number; pan: { x: number; y: number } }

  let gesture: Gesture | null = null
  const pointers = new Map<number, Pt>()

  const snapPt = (p: Pt): Pt => (grid ? [snap(p[0], GRID), snap(p[1], GRID)] : p)

  function cancelGesture() {
    if (gesture && 'before' in gesture) doc.preview(gesture.before)
    gesture = null
    marquee = null
    bindHint = null
    dockLine = null
    frameHint = null
    turnHint = null
    panning = false
  }

  function startPinch() {
    const [a, b] = [...pointers.values()]
    const r = stageRect()
    gesture = {
      kind: 'pinch',
      d: Math.max(dist(a!, b!), 1),
      mid: [(a![0] + b![0]) / 2 - r.left, (a![1] + b![1]) / 2 - r.top],
      zoom,
      pan: { ...pan },
    }
  }

  function down(e: PointerEvent) {
    if (editing) finishText()
    fitted = 0
    pointers.set(e.pointerId, [e.clientX, e.clientY])
    svg?.setPointerCapture(e.pointerId)
    hover = null
    if (pointers.size === 2) {
      cancelGesture()
      startPinch()
      return
    }
    if (pointers.size > 2) return
    e.preventDefault()
    stage?.focus({ preventScroll: true })
    const p = toScene(e.clientX, e.clientY)
    if (e.button === 1 || tool === 'hand' || spaceDown || !mayEdit) {
      gesture = { kind: 'pan', sx: e.clientX, sy: e.clientY, x: pan.x, y: pan.y }
      panning = true
      return
    }
    if (e.button !== 0) return
    const before = scene
    switch (tool) {
      case 'select':
        return selectDown(e, p)
      case 'rect':
      case 'ellipse':
      case 'diamond':
      case 'triangle':
      case 'hexagon':
      case 'parallelogram':
      case 'cylinder':
      case 'star':
      case 'cloud': {
        const start = snapPt(p)
        const el = newShape(tool, { x: start[0], y: start[1], w: 0, h: 0 }, style)
        doc.preview(add(before, el))
        gesture = { kind: 'shape', type: tool, id: el.id, start, before }
        return
      }
      case 'frame': {
        const start = snapPt(p)
        const el = newFrame({ x: start[0], y: start[1], w: 0, h: 0 }, style)
        doc.preview(add(before, el))
        gesture = { kind: 'shape', type: 'frame', id: el.id, start, before }
        return
      }
      case 'line':
      case 'arrow': {
        const target = bindTargetAt(before, p, 10 / zoom, new Set())
        const start = snapPt(p)
        const el = newLine(tool, start, start, style, target ? bindingAt(target, p) : null, null)
        doc.preview(add(before, el))
        gesture = { kind: 'line', el, before, exclude: new Set(target ? [target.id] : []) }
        dockLine = el.id
        return
      }
      case 'pen': {
        const el = newPen([p], style)
        doc.preview(add(before, el))
        gesture = { kind: 'pen', points: [p], id: el.id, before }
        return
      }
      case 'text': {
        const hit = hitTest(before, p, 6 / zoom, measure) ?? shapeAt(before, p)
        if (hit && hasText(hit)) startEditing(hit.id)
        else createText(p)
        return
      }
    }
  }

  function selectDown(e: PointerEvent, p: Pt) {
    const before = scene
    const reach = HANDLE / zoom
    if (turnable && turnHandle && dist(p, turnHandle) <= reach) {
      // A single element turns around its middle, several around the middle of all of them.
      const pivot = center(selBox!)
      gesture = { kind: 'turn', pivot, from: heading(pivot, p), base: selAngle, before, ids: selected }
      return
    }
    if (selBox) {
      const q = inFrame(p)
      for (const h of handles) {
        const hp = handlePoint(selBox, h)
        if (Math.abs(q[0] - hp[0]) <= reach && Math.abs(q[1] - hp[1]) <= reach) {
          // Several elements scale as one, with what lies in their frames; a frame alone keeps what is in it as it is.
          const ids = selected.size > 1 ? withContents(before, selected) : selected
          gesture = { kind: 'resize', handle: h, frame: selBox, before, ids }
          return
        }
      }
    }
    if (mayEdit && single && isLinear(single)) {
      if (labelTurnHandle && dist(p, labelTurnHandle) <= reach) {
        const pivot = labelCenter(single, before)
        gesture = { kind: 'turn', pivot, from: heading(pivot, p), base: labelAngle(single), before, ids: selected, line: single }
        return
      }
      const h = lineHandleAt(lineHandles(single, before, MIN_PIECE / zoom), p, reach)
      if (h) return grabLine(single, h, before, p)
    }
    const under = hitAll(before, p, 6 / zoom, measure)
    // The selection keeps the pointer, even below others; clicking it again
    // without moving selects the next one underneath (the elements lying
    // close or on top of each other are reached one after the other).
    const units = under.map(unit)
    const isSelection = (u: string[]) => u.length === selected.size && u.every((id) => selected.has(id))
    const keep = e.shiftKey ? -1 : units.findIndex(isSelection)
    const hit = keep >= 0 ? under[keep]! : under[0]
    let next: string[] | undefined
    for (let i = 1; keep >= 0 && i < units.length && !next; i++) {
      const u = units[(keep + i) % units.length]!
      if (!isSelection(u)) next = u
    }
    if (!hit) {
      if (!e.shiftKey) {
        selected = new Set()
        scope = null
      }
      gesture = { kind: 'marquee', start: p, base: selected }
      return
    }
    // A click outside the entered group leaves it.
    if (scope && !hit.groups?.includes(scope)) scope = null
    const picked = unit(hit)
    if (e.shiftKey) {
      const next = new Set(selected)
      if (picked.every((id) => next.has(id))) {
        for (const id of picked) next.delete(id)
        selected = next
        return
      }
      for (const id of picked) next.add(id)
      selected = next
    } else if (!picked.every((id) => selected.has(id))) {
      selected = new Set(picked)
    }
    if (mayEdit && !e.shiftKey && !e.altKey && isLinear(hit) && selected.size === 1 && selected.has(hit.id)) {
      // A line's label moves on its own, along the line and off it.
      if (onLineLabel(hit, before, measure, p)) {
        gesture = { kind: 'label', el: hit, center: labelCenter(hit, before), start: p, before, moved: false, next }
        return
      }
      // A line held by an element bends where it is dragged; its ends stay where they are.
      if (hit.start || hit.end) return grabLine(hit, bendAt(hit, before, p, reach), before, p, next)
    }
    let ids = selected
    let base = before
    // Alt-drag moves a copy (with what lies in its frames).
    if (e.altKey && mayEdit) {
      const all = withContents(before, ids)
      const made = copies(before.elements.filter((x) => all.has(x.id)), 0, before)
      base = add(before, ...made)
      ids = new Set(outermost(base, new Set(made.map((x) => x.id))))
    }
    const box = sceneBounds(base, ids) ?? { x: p[0], y: p[1], w: 0, h: 0 }
    gesture = { kind: 'move', start: p, before, base, ids, box, moved: false, next }
  }

  /** Takes hold of a line at one of its handles. */
  function grabLine(el: LinearEl, h: LineHandle, before: Scene, p: Pt, next?: string[]) {
    if (h.kind === 'end') {
      gesture = { kind: 'end', which: h.which, el, before }
      dockLine = el.id
      return
    }
    const r = route(el, before)
    if (h.kind === 'segment') {
      gesture = { kind: 'segment', el, route: r, index: h.index, start: p, before, moved: false, next }
      return
    }
    // A curve's bow becomes a point of its own; a new point goes in where it is taken.
    const points = h.kind === 'add' ? [...r.slice(0, h.index), [round(h.p[0]), round(h.p[1])] as Pt, ...r.slice(h.index)] : [...r]
    gesture = { kind: 'point', el: { ...el, points }, index: h.index, start: p, before, moved: false, next }
  }

  /** Where a point of a line lies level with: the points beside it, a bound end by its element. */
  function levelWith(el: LinearEl, i: number, scene: Scene): Pt | undefined {
    const bind = i === 0 ? el.start : i === el.points.length - 1 ? el.end : null
    const target = bind && !bind.at ? find(scene, bind.id) : undefined
    return target && isBox(target) ? anchorOf(target) : el.points[i]
  }

  function moveEvent(e: PointerEvent) {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [e.clientX, e.clientY])
    const g = gesture
    if (!g) {
      // Touch has no pointer to follow.
      hover = (tool === 'line' || tool === 'arrow') && mayEdit && e.pointerType !== 'touch' ? toScene(e.clientX, e.clientY) : null
      return
    }
    if (g.kind === 'pinch') {
      if (pointers.size < 2) return
      const [a, b] = [...pointers.values()]
      const r = stageRect()
      const mid: Pt = [(a![0] + b![0]) / 2 - r.left, (a![1] + b![1]) / 2 - r.top]
      const z = Math.min(8, Math.max(0.1, (g.zoom * dist(a!, b!)) / g.d))
      pan = { x: mid[0] - ((g.mid[0] - g.pan.x) * z) / g.zoom, y: mid[1] - ((g.mid[1] - g.pan.y) * z) / g.zoom }
      zoom = z
      return
    }
    if (g.kind === 'pan') {
      pan = { x: g.x + e.clientX - g.sx, y: g.y + e.clientY - g.sy }
      return
    }
    const p = toScene(e.clientX, e.clientY)
    switch (g.kind) {
      case 'move': {
        let dx = p[0] - g.start[0]
        let dy = p[1] - g.start[1]
        if (!g.moved && Math.hypot(dx, dy) * zoom < 3) return
        if (!mayEdit) return
        if (!g.moved && g.base !== g.before) selected = g.ids
        g.moved = true
        if (grid) {
          dx = snap(g.box.x + dx, GRID) - g.box.x
          dy = snap(g.box.y + dy, GRID) - g.box.y
        }
        const moved = move(g.base, g.ids, dx, dy)
        doc.preview(moved)
        frameHint = dropFrame(moved, g.ids)
        return
      }
      case 'resize':
        return resizeTo(g, snapPt(p), e.shiftKey)
      case 'turn': {
        const line = g.line
        // A label also settles along its line, either way round.
        const along = line ? directionAt(trace(line, g.before), line.label?.at ?? 0.5) : null
        const to = turnTo(g.base + heading(g.pivot, p) - g.from, e.shiftKey, along === null ? [] : [along, along + 180])
        doc.preview(line ? setAngle(g.before, g.ids, to) : turn(g.before, g.ids, g.pivot, to - g.base))
        turnHint = { p, angle: normAngle(to) }
        return
      }
      case 'end': {
        const target = bindTargetAt(g.before, p, 10 / zoom, new Set([g.el.id]))
        const pt = snapPt(p)
        const points = [...g.el.points]
        const i = g.which === 0 ? 0 : points.length - 1
        points[i] = pt
        if (g.el.path === 'elbow' && points.length > 2) {
          // The corner beside the end moves along, so the piece between stays level.
          const j = g.which === 0 ? 1 : points.length - 2
          points[j] = follow(g.el.points[i]!, g.el.points[j]!, pt)
        }
        // Dropped on an element, the end sticks to the spot it is on (near the middle: to the side facing the other end).
        const bind = target ? bindingAt(target, p) : null
        const next = g.which === 0 ? { ...g.el, points, start: bind } : { ...g.el, points, end: bind }
        doc.preview(replace(g.before, next))
        bindHint = target?.id ?? null
        return
      }
      case 'point': {
        if (!g.moved && dist(p, g.start) * zoom < 3) return
        g.moved = true
        const at = g.el.points[g.index]!
        let q: Pt = [at[0] + p[0] - g.start[0], at[1] + p[1] - g.start[1]]
        if (grid) q = snapPt(q)
        else {
          // Close to level with a point beside it, it is level.
          const tol = 6 / zoom
          for (const n of [levelWith(g.el, g.index - 1, g.before), levelWith(g.el, g.index + 1, g.before)]) {
            if (n && Math.abs(q[0] - n[0]) <= tol) q = [n[0], q[1]]
            if (n && Math.abs(q[1] - n[1]) <= tol) q = [q[0], n[1]]
          }
        }
        const points = [...g.el.points]
        points[g.index] = [round(q[0]), round(q[1])]
        doc.preview(replace(g.before, { ...g.el, points }))
        return
      }
      case 'segment': {
        if (!g.moved && dist(p, g.start) * zoom < 3) return
        g.moved = true
        const a = g.route[g.index]!
        const axis = isLevel(a, g.route[g.index + 1]!) ? 1 : 0
        let delta = p[axis] - g.start[axis]
        if (grid) delta = snap(a[axis] + delta, GRID) - a[axis]
        doc.preview(replace(g.before, { ...g.el, points: moveSegment(g.route, g.index, delta) }))
        return
      }
      case 'label': {
        if (!g.moved && dist(p, g.start) * zoom < 3) return
        g.moved = true
        const q: Pt = [g.center[0] + p[0] - g.start[0], g.center[1] + p[1] - g.start[1]]
        // It keeps its place along the line and its distance from it; close to the line, it sits on it.
        const { at, point } = nearestAlong(trace(g.el, g.before), q)
        let off: Pt = [round(q[0] - point[0]), round(q[1] - point[1])]
        if (Math.hypot(off[0], off[1]) * zoom < 8) off = [0, 0]
        doc.preview(replace(g.before, { ...g.el, label: { at: Math.round(at * 1000) / 1000, off } }))
        return
      }
      case 'shape': {
        let b = boxFrom(g.start, snapPt(p))
        if (e.shiftKey) {
          const side = Math.max(b.w, b.h)
          b = { x: p[0] < g.start[0] ? g.start[0] - side : g.start[0], y: p[1] < g.start[1] ? g.start[1] - side : g.start[1], w: side, h: side }
        }
        const el = find(scene, g.id)
        if (el && (isShape(el) || isFrame(el))) doc.preview(add(g.before, { ...el, ...b }))
        return
      }
      case 'line': {
        const target = bindTargetAt(g.before, p, 10 / zoom, g.exclude)
        let end = snapPt(p)
        if (e.shiftKey && !target) {
          // Steps of 15 degrees.
          const a = g.el.points[0]!
          const angle = Math.round(Math.atan2(end[1] - a[1], end[0] - a[0]) / (Math.PI / 12)) * (Math.PI / 12)
          const len = dist(a, end)
          end = [a[0] + Math.cos(angle) * len, a[1] + Math.sin(angle) * len]
        }
        g.el = { ...g.el, points: [g.el.points[0]!, end], end: target ? bindingAt(target, p) : null }
        doc.preview(add(g.before, g.el))
        bindHint = target?.id ?? null
        return
      }
      case 'pen': {
        const events = e.getCoalescedEvents?.() ?? [e]
        for (const ev of events.length ? events : [e]) {
          const q = toScene(ev.clientX, ev.clientY)
          if (dist(q, g.points[g.points.length - 1]!) * zoom >= 1.5) g.points.push(q)
        }
        const el = find(scene, g.id)
        if (el?.type === 'pen') doc.preview(add(g.before, { ...el, points: g.points }))
        return
      }
      case 'marquee': {
        const box = boxFrom(g.start, p)
        marquee = box
        // Whole groups only, and nothing locked.
        const byId = new Map(scene.elements.map((x) => [x.id, x]))
        const inside = new Set(elementsIn(scene, box).filter((id) => !byId.get(id)!.locked))
        const picked = [...inside].flatMap((id) => {
          const el = byId.get(id)!
          if (!el.groups) return [id]
          const u = unit(el)
          return u.every((x) => inside.has(x)) ? u : []
        })
        selected = new Set([...g.base, ...picked])
        return
      }
    }
  }

  /** The frame the moved elements would join if dropped now (one they are not in yet). */
  function dropFrame(moved: Scene, ids: ReadonlySet<string>): string | null {
    const after = settle(moved, ids)
    for (const id of outermost(moved, ids)) {
      const f = find(after, id)?.frame
      if (f && f !== find(moved, id)?.frame) return f
    }
    return null
  }

  /** An angle while turning: in steps of 15 degrees with Shift, else whole degrees, settling on right angles (and on extra ones). */
  function turnTo(deg: number, steps: boolean, extra: readonly number[] = []): number {
    if (steps) return Math.round(deg / 15) * 15
    for (const m of [0, 90, 180, 270, ...extra]) if (angleGap(deg, m) <= TURN_MAGNET) return m
    return Math.round(deg)
  }

  function resizeTo(g: Extract<Gesture, { kind: 'resize' }>, p: Pt, shift: boolean) {
    const els = g.before.elements.filter((x) => g.ids.has(x.id))
    const one = els.length === 1 ? els[0]! : null
    const keepRatio = shift || !one || one.type === 'image' || one.type === 'icon' || one.type === 'text'
    // A turned element is resized in its own frame; the opposite side stays where it is.
    const deg = one ? angleOf(one) : 0
    const nb = resizeBox(g.frame, g.handle, deg ? turnPt(p, center(g.frame), -deg) : p, keepRatio, 8)
    const placed = <E extends SceneElement>(el: E, b: Box): E => {
      if (!deg) return { ...el, ...b }
      const [cx, cy] = turnPt(center(b), center(g.frame), deg)
      return { ...el, x: round(cx - b.w / 2), y: round(cy - b.h / 2), w: round(b.w), h: round(b.h) }
    }
    if (one?.type === 'text') {
      const size = Math.min(200, Math.max(6, (one.size * nb.h) / Math.max(g.frame.h, 1)))
      const { w, h } = textBox({ ...one, size }, measure)
      const x = g.handle.includes('w') ? g.frame.x + g.frame.w - w : g.frame.x
      const y = g.handle.includes('n') ? g.frame.y + g.frame.h - h : g.frame.y
      doc.preview(replace(g.before, placed({ ...one, size: Math.round(size * 10) / 10 }, { x, y, w, h })))
      return
    }
    if (one && deg) {
      doc.preview(replace(g.before, placed(one, { x: round(nb.x), y: round(nb.y), w: round(nb.w), h: round(nb.h) })))
      return
    }
    doc.preview(replace(g.before, ...els.map((x) => fit(x, g.frame, nb))))
  }

  function up(e: PointerEvent) {
    pointers.delete(e.pointerId)
    const g = gesture
    if (!g) return
    if (g.kind === 'pinch') {
      if (pointers.size < 2) gesture = null
      return
    }
    gesture = null
    marquee = null
    bindHint = null
    dockLine = null
    frameHint = null
    turnHint = null
    panning = false
    switch (g.kind) {
      case 'turn':
        if (scene !== g.before) doc.commit(settle(scene, g.ids), g.before)
        return
      case 'move':
        // Dropped into a frame, they join it; dragged out, they leave it.
        if (g.moved) doc.commit(settle(scene, g.ids), g.before)
        else if (g.next) selectLater(g.next)
        return
      case 'point':
      case 'segment':
      case 'label':
        if (g.moved) doc.commit(settle(scene, [g.el.id]), g.before)
        else if (g.next) selectLater(g.next)
        return
      case 'resize': {
        const one = g.ids.size === 1 ? find(scene, [...g.ids][0]!) : undefined
        // A frame takes in what lies wholly in it now and lets go of what is outside.
        doc.commit(one && isFrame(one) ? enclose(scene, one.id) : settle(scene, g.ids), g.before)
        return
      }
      case 'end':
        doc.commit(settle(scene, [g.el.id]), g.before)
        return
      case 'shape': {
        let el = find(scene, g.id)
        if (!el || !(isShape(el) || isFrame(el))) return
        if (el.w * zoom < 6 && el.h * zoom < 6) {
          // A click: a shape (or frame) of the usual size there.
          const [w, h] = isFrame(el) ? [320, 200] : [120, 80]
          el = { ...el, x: g.start[0] - w / 2, y: g.start[1] - h / 2, w, h }
        }
        selected = new Set([el.id])
        tool = 'select'
        if (isFrame(el)) {
          // What lies wholly in it joins it; then its title is written.
          doc.commit(enclose(add(g.before, el), el.id), g.before)
          startEditing(el.id)
          return
        }
        doc.commit(settle(add(g.before, el), [el.id]), g.before)
        return
      }
      case 'line': {
        if (dist(g.el.points[0]!, g.el.points[1]!) * zoom < 6 && !g.el.end) {
          doc.preview(g.before)
          return
        }
        doc.commit(settle(scene, [g.el.id]), g.before)
        selected = new Set([g.el.id])
        tool = 'select'
        return
      }
      case 'pen': {
        const el = find(scene, g.id)
        if (el?.type !== 'pen') return
        doc.commit(settle(add(g.before, { ...el, points: simplify(g.points, 0.6 / zoom) }), [el.id]), g.before)
        return
      }
    }
  }

  /** Selecting the element underneath waits for a possible double-click. */
  let cycleTimer: ReturnType<typeof setTimeout> | undefined

  /** Selects the element underneath after a moment: a double-click edits the text instead. */
  function selectLater(next: string[]) {
    clearTimeout(cycleTimer)
    cycleTimer = setTimeout(() => (selected = new Set(next)), 250)
  }

  function dblclick(e: MouseEvent) {
    clearTimeout(cycleTimer)
    if (!mayEdit || tool !== 'select') return
    const p = toScene(e.clientX, e.clientY)
    // On a line: a point goes, right angles find their own way again.
    if (single && isLinear(single)) {
      const h = lineHandleAt(lineHandles(single, scene, MIN_PIECE / zoom), p, HANDLE / zoom)
      if (h?.kind === 'point' && !h.implicit) {
        doc.commit(replace(scene, { ...single, points: single.points.filter((_, i) => i !== h.index) }))
        return
      }
      if (h?.kind === 'segment' && single.points.length > 2) {
        doc.commit(replace(scene, { ...single, points: [single.points[0]!, single.points[single.points.length - 1]!] }))
        return
      }
    }
    // Inside an empty shape too: its label.
    const hit = hitTest(scene, p, 6 / zoom, measure) ?? shapeAt(scene, p)
    // Into a group: what lies in it is picked, one level deeper.
    const inner = hit ? groupAt(hit, scope) : null
    if (hit && inner) {
      scope = inner
      selected = new Set(unit(hit))
      return
    }
    if (hit && hasText(hit)) startEditing(hit.id)
    else if (!hit) createText(p)
  }

  /** Leaves the entered group: the group itself is selected, inside the group around it (if entered). */
  function leaveGroup() {
    const g = scope
    if (!g) return
    const gs = scene.elements.find((e) => e.groups?.includes(g))?.groups ?? []
    scope = gs[gs.indexOf(g) + 1] ?? null
    selected = new Set(scene.elements.filter((e) => e.groups?.includes(g) && !e.locked).map((e) => e.id))
  }

  // --- Context menu on the canvas -----------------------------------------

  function openMenu(e: MouseEvent) {
    // Shift+right-click keeps the browser's own menu.
    if (!mayEdit || e.shiftKey) return
    e.preventDefault()
    if (editing) finishText()
    cancelGesture()
    const p = toScene(e.clientX, e.clientY)
    const top = hitAll(scene, p, 6 / zoom, measure, true)[0] ?? shapeAt(scene, p)
    let items: MenuItem[]
    if (top?.locked) {
      // Locked elements are reached only here (and through "Unlock all").
      const ids = new Set(unitOf(scene, top, scope))
      items = [{ label: s.unlock, icon: 'unlock', action: () => unlock(ids) }]
    } else if (top) {
      if (scope && !top.groups?.includes(scope)) scope = null
      const picked = unit(top)
      if (!picked.every((id) => selected.has(id))) selected = new Set(picked)
      items = [
        ...(units.length >= 2 ? [{ label: s.group, icon: 'group-elements' as const, action: groupSelection }] : []),
        ...(grouped ? [{ label: s.ungroup, icon: 'ungroup-elements' as const, action: ungroupSelection }] : []),
        { label: s.frameSelection, icon: 'frame', action: frameSelection },
        ...(single && isFrame(single) ? [{ label: s.removeFrame, icon: 'ungroup-elements' as const, action: removeFrame }] : []),
        { label: s.lock, icon: 'lock', action: toggleLock },
        { label: s.duplicate, icon: 'copy', action: duplicate, separator: true },
        { label: s.delete, icon: 'trash', action: deleteSelection, danger: true },
      ]
    } else {
      selected = new Set()
      scope = null
      items = [{ label: s.selectAll, icon: 'pointer', action: selectAll }]
      if (lockedCount) items.push({ label: s.unlockAll(lockedCount), icon: 'unlock', action: unlockAll })
    }
    canvasMenu = { x: e.clientX, y: e.clientY, items }
  }

  function selectAll() {
    scope = null
    selected = new Set(scene.elements.filter((x) => !x.locked).map((x) => x.id))
  }

  // --- Text ---------------------------------------------------------------

  function createText(p: Pt) {
    const before = scene
    const el = newText(snapPt(p), style, measure)
    doc.preview(add(before, el))
    editing = { id: el.id, before, created: true }
    editText = ''
    selected = new Set([el.id])
  }

  function startEditing(id: string) {
    const el = find(scene, id)
    if (!el || !hasText(el) || !mayEdit) return
    editing = { id, before: scene, created: false }
    editText = el.text
    selected = new Set([id])
  }

  function typed(text: string) {
    editText = text
    const el = editing && find(scene, editing.id)
    if (!el || !hasText(el)) return
    const next = el.type === 'text' ? { ...el, text, ...textBox({ ...el, text }, measure) } : { ...el, text }
    doc.preview(replace(scene, next))
  }

  function finishText() {
    const ed = editing
    if (!ed) return
    editing = null
    const el = find(scene, ed.id)
    if (!el) return
    if (el.type === 'text' && el.text.trim() === '') {
      if (ed.created) doc.preview(ed.before)
      else doc.commit(remove(scene, new Set([el.id])), ed.before)
      selected = new Set()
    } else {
      doc.commit(settle(scene, [el.id]), ed.before)
    }
    tool = 'select'
    stage?.focus({ preventScroll: true })
  }

  /** Where the text box sits on screen, in the element's font. */
  const editBox = $derived.by(() => {
    const el = editing && find(scene, editing.id)
    if (!el || !hasText(el)) return null
    const lh = el.size * LINE_HEIGHT
    const lines = Math.max(1, editText.split('\n').length)
    const widest = Math.max(...editText.split('\n').map((l) => measure(l, el.font, el.size)), el.size)
    let x: number
    let y: number
    let w: number
    let align = el.align
    // A turned element (or label) turns its text box around the same middle.
    let deg = angleOf(el)
    let mid: Pt = isBox(el) ? center(el) : [0, 0]
    if (el.type === 'text') {
      x = el.x
      y = el.y
      w = widest + el.size
    } else if (el.type === 'frame') {
      const area = frameTitleArea(el)
      x = area.x
      y = area.y
      w = area.w
    } else if (isShape(el)) {
      const area = labelArea(el)
      w = Math.max(area.w, el.size * 2)
      x = area.x + area.w / 2 - w / 2
      y = labelTop(el, area, lines * lh)
    } else {
      const [mx, my] = labelCenter(el, scene)
      w = Math.max(widest + el.size, 80)
      x = mx - w / 2
      y = my - (lines * lh) / 2
      align = 'center'
      deg = labelAngle(el)
      mid = [mx, my]
    }
    return {
      '--turn': `${deg}deg`,
      '--ox': `${(mid[0] - x) * zoom}px`,
      '--oy': `${(mid[1] - y) * zoom}px`,
      '--x': `${x * zoom + pan.x}px`,
      '--y': `${y * zoom + pan.y}px`,
      '--w': `${w * zoom + 4}px`,
      '--h': `${lines * lh * zoom + 4}px`,
      '--size': `${el.size * zoom}px`,
      '--align': align,
      '--family': el.font === 'serif' ? 'var(--font-serif)' : el.font === 'mono' ? 'var(--font-mono)' : 'var(--font-ui)',
      '--ink': el.stroke === 'ink' ? 'var(--text)' : `var(--draw-${el.stroke})`,
    }
  })

  function textKey(e: KeyboardEvent) {
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
      e.preventDefault()
      e.stopPropagation()
      finishText()
    }
  }

  // --- Icons --------------------------------------------------------------

  /** A picture from the library; a single-color one takes the current color. */
  function insertPicture(file: FileData, mono: boolean) {
    if (!mayEdit) return
    const r = stageRect()
    const c = toScene(r.left + r.width / 2, r.top + r.height / 2)
    const k = Math.min(1, 96 / Math.max(file.w, file.h))
    const w = Math.max(16, file.w * k)
    const h = Math.max(16, file.h * k)
    const key = newId()
    const el = newImage(key, { x: c[0] - w / 2, y: c[1] - h / 2, w, h }, mono, style.stroke)
    doc.commit(settle(add({ ...scene, files: { ...scene.files, [key]: file } }, el), [el.id]))
    selected = new Set([el.id])
    tool = 'select'
  }

  /** Puts a built-in icon in the middle of the view, in the current color and width. */
  function insertIcon(name: string) {
    if (!mayEdit) return
    const r = stageRect()
    const c = toScene(r.left + r.width / 2, r.top + r.height / 2)
    const size = 64
    const el = newIcon(name, { x: c[0] - size / 2, y: c[1] - size / 2, w: size, h: size }, style)
    doc.commit(settle(add(scene, el), [el.id]))
    selected = new Set([el.id])
    tool = 'select'
  }

  // --- Keyboard -----------------------------------------------------------

  const TOOL_KEYS: Record<string, Tool> = { v: 'select', '1': 'select', h: 'hand', r: 'rect', o: 'ellipse', d: 'diamond', l: 'line', a: 'arrow', p: 'pen', t: 'text', f: 'frame' }
  /** Option or Alt with a letter (by its place on the keyboard: Option changes the character on a Mac). */
  const ALIGN_KEYS: Record<string, AlignTo> = { KeyA: 'left', KeyH: 'center', KeyD: 'right', KeyW: 'top', KeyV: 'middle', KeyS: 'bottom' }

  function key(e: KeyboardEvent) {
    const target = e.target as HTMLElement | null
    if (target?.closest('input, textarea, select, [contenteditable]')) return
    // Buttons keep Enter and Space.
    if (target?.closest('button') && (e.key === 'Enter' || e.key === ' ')) return
    const mod = e.metaKey || e.ctrlKey
    const k = e.key.toLowerCase()
    if (e.key === ' ') {
      spaceDown = true
      e.preventDefault()
      return
    }
    if (mod && k === 'z') {
      e.preventDefault()
      if (!mayEdit) return
      if (e.shiftKey) doc.redo()
      else doc.undo()
      return
    }
    if (mod && k === 'y') {
      e.preventDefault()
      if (mayEdit) doc.redo()
      return
    }
    if (mod && k === 'a') {
      e.preventDefault()
      selectAll()
      return
    }
    if (mod && k === 'c') {
      if (!selection.length) return
      e.preventDefault()
      const elements = selectedWithContents()
      const files = Object.fromEntries(elements.flatMap((x) => (x.type === 'image' && scene.files[x.file] ? [[x.file, scene.files[x.file]!]] : [])))
      clipboard = { elements, files }
      return
    }
    if (mod && k === 'v') {
      if (!clipboard || !mayEdit) return
      e.preventDefault()
      const made = copies(clipboard.elements, 20, scene)
      addCopies({ ...scene, files: { ...scene.files, ...clipboard.files } }, made)
      clipboard = { ...clipboard, elements: made }
      return
    }
    if (mod && e.altKey && e.code === 'KeyG') {
      e.preventDefault()
      frameSelection()
      return
    }
    if (mod && k === 'g') {
      if (e.shiftKey) {
        // Without a group to end, the app's own shortcut (the graph) goes ahead.
        if (!mayEdit || !grouped) return
        e.stopPropagation()
        e.preventDefault()
        ungroupSelection()
        return
      }
      e.preventDefault()
      groupSelection()
      return
    }
    if (mod && e.shiftKey && k === 'l') {
      e.preventDefault()
      toggleLock()
      return
    }
    // ⌘⇧D is the app's daily note.
    if (mod && k === 'd' && !e.shiftKey) {
      e.preventDefault()
      duplicate()
      return
    }
    if (mod && (e.key === ']' || e.key === '[')) {
      e.preventDefault()
      setOrder(e.key === ']' ? (e.shiftKey ? 'front' : 'forward') : e.shiftKey ? 'back' : 'backward')
      return
    }
    if (mod) return
    if (e.altKey && mayEdit && (ALIGN_KEYS[e.code] || e.code === 'KeyH' || e.code === 'KeyV')) {
      e.preventDefault()
      if (e.shiftKey) {
        if (e.code === 'KeyH' || e.code === 'KeyV') distributeAlong(e.code === 'KeyH' ? 'x' : 'y')
      } else {
        alignTo(ALIGN_KEYS[e.code]!)
      }
      return
    }
    if (e.key === 'Escape') {
      if (embedOpen) embedOpen = false
      else if (gesture) cancelGesture()
      else if (iconsOpen) iconsOpen = false
      else if (tool !== 'select') tool = 'select'
      else if (scope) leaveGroup()
      else if (selected.size) selected = new Set()
      // Nothing left to undo here: then it is for the window (leaving the full screen).
      else return
      e.preventDefault()
      return
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      deleteSelection()
      return
    }
    if (e.key.startsWith('Arrow') && selected.size && mayEdit) {
      e.preventDefault()
      const step = e.shiftKey ? 10 : 1
      const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
      const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
      const ids = new Set(selection.filter((x) => !x.locked).map((x) => x.id))
      if (ids.size) doc.commit(settle(move(scene, ids, dx, dy), ids))
      return
    }
    if (e.key === 'Enter' && single && hasText(single)) {
      e.preventDefault()
      startEditing(single.id)
      return
    }
    if (e.key === '+' || e.key === '=') return zoomBy(1.2)
    if (e.key === '-') return zoomBy(1 / 1.2)
    if (e.key === '!' || (e.shiftKey && e.code === 'Digit1')) return fitView()
    if (k === 'g') return setGrid(!grid)
    if (k === 'i' && mayEdit) {
      iconsOpen = !iconsOpen
      return
    }
    const t = TOOL_KEYS[k]
    if (t && (mayEdit || t === 'hand')) tool = t
  }

  function keyUp(e: KeyboardEvent) {
    if (e.key === ' ') spaceDown = false
  }

  // --- Overlay geometry ---------------------------------------------------

  const hs = $derived(HANDLE / zoom)
  /** The handle whose resize cursor fits h of a frame turned by deg (cursors only point eight ways). */
  function cursorOf(h: Handle, deg: number): Handle {
    const i = ALL_HANDLES.indexOf(h)
    return ALL_HANDLES[(((i + Math.round(deg / 45)) % 8) + 8) % 8]!
  }
  /** The element a line would dock to at the pointer, and how. */
  const hoverDock = $derived.by(() => {
    if (!hover || (tool !== 'line' && tool !== 'arrow')) return null
    const target = bindTargetAt(scene, hover, 10 / zoom, new Set())
    return target ? { target, binding: bindingAt(target, hover) } : null
  })
  /** The outline of an element in the overlay: its own box turned with it, or what it covers. */
  function outlineOf(el: SceneElement, by: number): { box: Box; turn: string | null } {
    return isBox(el) ? { box: grow({ x: el.x, y: el.y, w: el.w, h: el.h }, by), turn: turnOf(el) } : { box: grow(bounds(el, scene), by), turn: null }
  }
  const hintBox = $derived.by(() => {
    const id = bindHint ?? frameHint ?? hoverDock?.target.id
    const el = id ? find(scene, id) : undefined
    return el && isBox(el) ? outlineOf(el, 4) : null
  })
  /**
   * Where line ends dock: at the pointer before a line is drawn (in the
   * middle, the end goes round to face the other end), and the bound ends of
   * the line being placed.
   */
  const docks = $derived.by((): { p: Pt; middle: boolean }[] => {
    if (hoverDock) {
      const { target, binding } = hoverDock
      if (!binding.at) return [{ p: anchorOf(target), middle: true }]
      return [{ p: endPoint(target, anchorOf(target), style.path === 'elbow', binding.at), middle: false }]
    }
    const el = dockLine ? find(scene, dockLine) : undefined
    if (!el || !isLinear(el)) return []
    const r = route(el, scene)
    return [...(el.start ? [r[0]!] : []), ...(el.end ? [r[r.length - 1]!] : [])].map((p) => ({ p, middle: false }))
  })
  /** Each group or element of a selection of several; the members of a single group. */
  const outlines = $derived(
    units.length > 1
      ? units.map((u) => (u.length === 1 ? outlineOf(find(scene, u[0]!)!, 3) : { box: grow(sceneBounds(scene, new Set(u))!, 3), turn: null }))
      : selection.length > 1
        ? selection.map((x) => outlineOf(x, 3))
        : [],
  )
  /** The entered group. */
  const scopeBox = $derived.by(() => {
    const g = scope
    const b = g ? sceneBounds(scene, new Set(scene.elements.filter((e) => e.groups?.includes(g)).map((e) => e.id))) : null
    return b ? grow(b, 8) : null
  })
  const frameBox = $derived(selBox ? grow(selBox, single && isLinear(single) ? 0 : 3 / zoom) : null)
  /** The selection frame and its handles turn with a single turned element. */
  const frameTurn = $derived(selBox && selAngle ? rotation(selAngle, center(selBox)) : null)
  /** Where the handle that turns the selection sits: above its frame (turned with it). */
  const turnHandle = $derived.by((): Pt | null => {
    if (!turnable || !selBox || editing) return null
    return turnPt([selBox.x + selBox.w / 2, selBox.y - TURN_GAP / zoom], center(selBox), selAngle)
  })
  const lineHandleList = $derived(mayEdit && single && isLinear(single) && !editing ? lineHandles(single, scene, MIN_PIECE / zoom) : [])
  /** The label of the selected line, which can be moved and turned. */
  const lineLabel = $derived(mayEdit && single && isLinear(single) && !editing ? lineLabelBox(single, scene, measure) : null)
  const labelTurn = $derived(lineLabel && single && isLinear(single) ? rotation(labelAngle(single), center(lineLabel)) : null)
  /** Where the handle that turns the label sits: above it (turned with it). */
  const labelTurnHandle = $derived.by((): Pt | null => {
    if (!lineLabel || !single || !isLinear(single) || anyLocked) return null
    return turnPt([lineLabel.x + lineLabel.w / 2, lineLabel.y - TURN_GAP / zoom], center(lineLabel), labelAngle(single))
  })

  const tools: { id: Tool; icon: IconName; label: string }[] = [
    { id: 'select', icon: 'pointer', label: s.tool.select },
    { id: 'hand', icon: 'move', label: s.tool.hand },
    { id: 'rect', icon: 'square', label: s.tool.rect },
    { id: 'ellipse', icon: 'circle', label: s.tool.ellipse },
    { id: 'diamond', icon: 'diamond', label: s.tool.diamond },
    { id: 'line', icon: 'line', label: s.tool.line },
    { id: 'arrow', icon: 'arrow', label: s.tool.arrow },
    { id: 'pen', icon: 'pencil', label: s.tool.pen },
    { id: 'text', icon: 'text', label: s.tool.text },
    { id: 'frame', icon: 'frame', label: s.tool.frame },
  ]

  const saveText = $derived(
    !mayEdit
      ? s.readOnly
      : doc.save === 'saving'
        ? s.saving
        : doc.save === 'pending'
          ? s.pending
          : doc.save === 'failed'
            ? s.failed(errorMessage(new ApiError(0, doc.failure || 'network')))
            : doc.save === 'conflict'
              ? s.conflict
              : s.saved,
  )

  const stageVars = $derived({
    '--grid': `${GRID * zoom}px`,
    '--gx': `${pan.x}px`,
    '--gy': `${pan.y}px`,
  })
</script>

<svelte:window
  onkeyup={keyUp}
  onpointerdown={(e) => {
    if (embedOpen && embedWrap && !embedWrap.contains(e.target as Node)) embedOpen = false
  }}
  onbeforeunload={(e) => {
    if (doc.dirty) e.preventDefault()
  }}
/>

{#if doc.status === 'not-a-drawing'}
  <AttachmentView {path} />
{:else if doc.status === 'missing'}
  <EmptyState title={s.missingTitle} text={strings.note.notFoundText(name)} />
{:else if doc.status === 'error'}
  <EmptyState title={s.errorTitle} text={strings.note.errorText}>
    <button type="button" class="button" onclick={() => void doc.load()}>{strings.note.retry}</button>
  </EmptyState>
{:else}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <section class="drawing-editor" aria-label={s.label(name)} onkeydown={key}>
    <header>
      <h1>{name}</h1>
      <span class="save" class:problem={doc.save === 'failed' || doc.save === 'conflict'} aria-live="polite">{saveText}</span>
      <span class="spacer"></span>
      {#if doc.save === 'conflict'}
        <button type="button" class="button" onclick={() => void doc.takeTheirs()}>{s.takeTheirs}</button>
        <button type="button" class="button" onclick={() => void doc.keepMine()}>{s.keepMine}</button>
      {/if}
      <button type="button" class="button" title={strings.links.open} aria-haspopup="dialog" onclick={() => (app.linkDialog = path)}>
        <Icon name="link" size={16} />
        <span class="label">{strings.links.open}</span>
      </button>
      <button type="button" class="button" title={s.download} aria-haspopup="menu" aria-expanded={downloadMenu !== null} onclick={openDownload}>
        <Icon name="download" size={16} />
        <span class="label">{s.download}</span>
      </button>
      {#if !readonly}
        <div class="embed-wrap" bind:this={embedWrap}>
          <button type="button" class="button" aria-expanded={embedOpen} title={s.embed.button} onclick={() => (embedOpen = !embedOpen)}>
            <Icon name="note" size={16} />
            <span class="label">{s.embed.button}</span>
          </button>
          {#if embedOpen}
            <div class="embed-help" role="dialog" aria-label={s.embed.title}>
              <p class="title">{s.embed.title}</p>
              <div class="code">
                <code>{embedCode}</code>
                <button type="button" class="button" onclick={() => void copyEmbed()}>
                  <Icon name="copy" size={15} />
                  {s.embed.copy}
                </button>
              </div>
              {#each [s.embed.how, s.embed.width, s.embed.insert] as text, i (i)}
                <!-- On one line: whitespace here would show between code and text. -->
                <p>{#each text.split(EMBED_SAMPLE) as part, j (j)}{#if j % 2}<code class="sample">{part}</code>{:else}{part}{/if}{/each}</p>
              {/each}
            </div>
          {/if}
        </div>
      {/if}
      <button type="button" class="button primary" onclick={done}>
        <Icon name={readonly ? 'close' : 'check'} size={16} />
        {s.done}
      </button>
    </header>

    <div class="workspace">
      <div class="toolbar" role="toolbar" aria-label={s.tools} bind:this={toolbar}>
        {#each tools as t (t.id)}
          {#if mayEdit || t.id === 'select' || t.id === 'hand'}
            <button
              type="button"
              class="tool"
              class:on={tool === t.id}
              title={t.label}
              aria-label={t.label}
              aria-pressed={tool === t.id}
              onclick={() => {
                tool = t.id
                if (t.id !== 'select') selected = new Set()
              }}
            >
              <Icon name={t.icon} size={19} />
            </button>
          {/if}
          {#if t.id === 'diamond' && mayEdit}
            <button
              type="button"
              class="tool more"
              class:on={isMoreShape(tool) && !shapesOpen}
              title={s.tool.more}
              aria-label={s.tool.more}
              aria-expanded={shapesOpen}
              onclick={() => (shapesOpen = !shapesOpen)}
            >
              <Icon name={shapesOpen ? 'chevron-down' : moreShape} size={19} />
            </button>
            {#if shapesOpen}
              <div class="more-shapes" role="group" aria-label={s.tool.more}>
                {#each MORE_SHAPES as m (m)}
                  <button
                    type="button"
                    class="tool"
                    class:on={tool === m}
                    title={s.tool[m]}
                    aria-label={s.tool[m]}
                    aria-pressed={tool === m}
                    onclick={() => {
                      tool = m
                      moreShape = m
                      selected = new Set()
                    }}
                  >
                    <Icon name={m} size={19} />
                  </button>
                {/each}
              </div>
            {/if}
          {/if}
        {/each}
        {#if mayEdit}
          <button type="button" class="tool" class:on={iconsOpen} title={s.tool.icons} aria-label={s.tool.icons} aria-pressed={iconsOpen} onclick={() => (iconsOpen = !iconsOpen)}>
            <Icon name="image" size={19} />
          </button>
          <span class="sep"></span>
          <button type="button" class="tool" title={s.undo} aria-label={s.undo} disabled={!doc.canUndo} onclick={() => doc.undo()}>
            <Icon name="undo" size={19} />
          </button>
          <button type="button" class="tool" title={s.redo} aria-label={s.redo} disabled={!doc.canRedo} onclick={() => doc.redo()}>
            <Icon name="redo" size={19} />
          </button>
          <span class="sep"></span>
          <button type="button" class="tool" class:on={propsShown} title={s.properties} aria-label={s.properties} aria-pressed={propsShown} onclick={toggleProps}>
            <Icon name="panel" size={19} />
          </button>
        {/if}
      </div>

      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div
        class="stage tool-{tool}"
        class:grid
        class:panning
        class:space={spaceDown}
        bind:this={stage}
        tabindex="0"
        use:cssVars={stageVars}
      >
        {#if doc.status === 'loading'}
          <p class="loading">{s.loading}</p>
        {/if}
        <svg
          bind:this={svg}
          class="dn-drawing canvas"
          role="img"
          aria-label={s.canvas}
          onpointerdown={down}
          onpointermove={moveEvent}
          onpointerup={up}
          onpointercancel={(e) => {
            pointers.delete(e.pointerId)
            cancelGesture()
          }}
          onpointerleave={() => (hover = null)}
          ondblclick={dblclick}
          oncontextmenu={openMenu}
        >
          <g transform="translate({pan.x} {pan.y}) scale({zoom})">
            <g bind:this={layerEl}></g>
            <g class="overlay">
              {#if scopeBox}
                <rect class="scope" x={scopeBox.x} y={scopeBox.y} width={scopeBox.w} height={scopeBox.h} rx={6 / zoom} vector-effect="non-scaling-stroke" />
              {/if}
              {#if hintBox}
                {@const b = hintBox.box}
                <rect class="hint" x={b.x} y={b.y} width={b.w} height={b.h} rx={6 / zoom} transform={hintBox.turn} vector-effect="non-scaling-stroke" />
              {/if}
              {#each outlines as o, i (i)}
                <rect class="outline" x={o.box.x} y={o.box.y} width={o.box.w} height={o.box.h} transform={o.turn} vector-effect="non-scaling-stroke" />
              {/each}
              {#if frameBox && !(single && isLinear(single)) && !editing}
                <g transform={frameTurn}>
                  <rect class="frame" x={frameBox.x} y={frameBox.y} width={frameBox.w} height={frameBox.h} vector-effect="non-scaling-stroke" />
                  {#if turnHandle}
                    {@const tx = selBox!.x + selBox!.w / 2}
                    <line class="stick" x1={tx} y1={frameBox.y} x2={tx} y2={selBox!.y - TURN_GAP / zoom + hs / 2} vector-effect="non-scaling-stroke" />
                    <circle class="handle turn" cx={tx} cy={selBox!.y - TURN_GAP / zoom} r={hs / 2} vector-effect="non-scaling-stroke" />
                  {/if}
                  {#each handles as h (h)}
                    {@const hp = handlePoint(selBox!, h)}
                    <rect class="handle h-{cursorOf(h, selAngle)}" x={hp[0] - hs / 2} y={hp[1] - hs / 2} width={hs} height={hs} rx={2 / zoom} vector-effect="non-scaling-stroke" />
                  {/each}
                </g>
              {/if}
              {#if lineLabel}
                <g transform={labelTurn}>
                  <rect class="label" x={lineLabel.x} y={lineLabel.y} width={lineLabel.w} height={lineLabel.h} rx={4} vector-effect="non-scaling-stroke" />
                  {#if labelTurnHandle}
                    {@const tx = lineLabel.x + lineLabel.w / 2}
                    <line class="stick" x1={tx} y1={lineLabel.y} x2={tx} y2={lineLabel.y - TURN_GAP / zoom + hs / 2} vector-effect="non-scaling-stroke" />
                    <circle class="handle turn" cx={tx} cy={lineLabel.y - TURN_GAP / zoom} r={hs / 2} vector-effect="non-scaling-stroke" />
                  {/if}
                </g>
              {/if}
              {#each lineHandleList as h, i (i)}
                {#if h.kind === 'segment'}
                  {@const [w, ht] = h.level ? [hs * 1.6, hs * 0.7] : [hs * 0.7, hs * 1.6]}
                  <rect class="handle segment" class:level={h.level} x={h.p[0] - w / 2} y={h.p[1] - ht / 2} width={w} height={ht} rx={hs * 0.35} vector-effect="non-scaling-stroke" />
                {:else}
                  <circle class="handle {h.kind}" cx={h.p[0]} cy={h.p[1]} r={h.kind === 'add' ? hs / 3 : hs / 2} vector-effect="non-scaling-stroke" />
                {/if}
              {/each}
              {#each docks as d, i (i)}
                <circle class="dock" class:middle={d.middle} cx={d.p[0]} cy={d.p[1]} r={(d.middle ? 7 : 4.5) / zoom} vector-effect="non-scaling-stroke" />
              {/each}
              {#if marquee}
                <rect class="marquee" x={marquee.x} y={marquee.y} width={marquee.w} height={marquee.h} vector-effect="non-scaling-stroke" />
              {/if}
              {#if turnHint}
                <text class="turn-hint" x={turnHint.p[0] + 14 / zoom} y={turnHint.p[1] - 14 / zoom} font-size={12 / zoom}>{s.degrees(turnHint.angle)}</text>
              {/if}
            </g>
          </g>
        </svg>

        {#if editing && editBox}
          <textarea
            class="text-edit"
            aria-label={s.textLabel}
            value={editText}
            spellcheck="true"
            use:cssVars={editBox}
            use:focusOnMount
            oninput={(e) => typed(e.currentTarget.value)}
            onkeydown={textKey}
            onblur={finishText}
          ></textarea>
        {/if}

        <div class="zoom">
          <button type="button" title={s.zoomOut} aria-label={s.zoomOut} onclick={() => zoomBy(1 / 1.2)}><Icon name="zoom-out" size={17} /></button>
          <button type="button" class="pct" title={s.zoomReset} aria-label={s.zoomReset} onclick={() => zoomBy(1 / zoom)}>{s.zoom(Math.round(zoom * 100))}</button>
          <button type="button" title={s.zoomIn} aria-label={s.zoomIn} onclick={() => zoomBy(1.2)}><Icon name="zoom-in" size={17} /></button>
          <button type="button" title={s.zoomFit} aria-label={s.zoomFit} onclick={() => fitView()}><Icon name="fit" size={17} /></button>
          <button type="button" title={layout.full ? s.leaveFull : s.full} aria-label={layout.full ? s.leaveFull : s.full} onclick={() => void layout.showFull(!layout.full)}><Icon name={layout.full ? 'shrink' : 'expand'} size={17} /></button>
        </div>
      </div>

      <!-- One card at a time, so the canvas keeps its room. -->
      {#if mayEdit && iconsOpen}
        <IconLibrary onpick={insertPicture} onbuiltin={insertIcon} onclose={() => (iconsOpen = false)} />
      {:else if propsShown}
        <DrawingProps
          style={panelStyle}
          keys={panelKeys}
          hasSelection={selection.length > 0}
          sketchy={scene.sketchy}
          {grid}
          units={units.length}
          {grouped}
          locked={selection.length > 0 && selection.every((e) => e.locked)}
          {lockedCount}
          frame={single !== null && isFrame(single)}
          angle={shownAngle}
          labelAngle={angleTargets.length > 0 && angleTargets.every(isLinear)}
          onstyle={setStyle}
          onangle={setTurn}
          onorder={setOrder}
          onduplicate={duplicate}
          ondelete={deleteSelection}
          onsketchy={setSketchy}
          ongrid={setGrid}
          onalign={alignTo}
          ondistribute={distributeAlong}
          ongroup={groupSelection}
          onungroup={ungroupSelection}
          onlock={toggleLock}
          onunlockall={unlockAll}
          onframe={frameSelection}
          onremoveframe={removeFrame}
        />
      {/if}
    </div>
    {#if downloadMenu}
      <ContextMenu x={downloadMenu.x} y={downloadMenu.y} items={downloadMenu.items} onclose={() => (downloadMenu = null)} />
    {/if}
    {#if canvasMenu}
      <ContextMenu x={canvasMenu.x} y={canvasMenu.y} items={canvasMenu.items} onclose={() => (canvasMenu = null)} />
    {/if}
  </section>
{/if}

<style>
  /* The canvas has all the room; the tools and the properties float over it. */
  .drawing-editor {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    grid-template-columns: minmax(0, 1fr);
    height: 100%;
    min-height: 0;
  }
  .workspace {
    display: contents;
  }
  @media (min-width: 761px) {
    /* Below the zoom, and above the tools when it is long. */
    .workspace > :global(aside) {
      z-index: 2;
      grid-row: 2;
      grid-column: 1;
      align-self: start;
      justify-self: end;
      max-height: calc(100% - 114px);
      margin: 40px 12px 0 0;
      border: 1px solid var(--line);
      border-radius: 14px;
      background: var(--bg-raised);
      box-shadow: var(--shadow);
      scrollbar-width: thin;
      animation: come 0.14s ease-out;
    }
  }
  @keyframes come {
    from {
      opacity: 0;
    }
  }
  header {
    position: relative;
    z-index: 3;
    container: canvas / inline-size;
    display: flex;
    grid-row: 1;
    grid-column: 1;
    align-items: center;
    gap: 2px;
    height: var(--toolbar-height);
    padding: 0 var(--trail, var(--space-3)) 0 var(--header-lead, var(--space-6));
  }
  h1 {
    overflow: hidden;
    font-size: var(--text-md);
    font-weight: 650;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .save {
    flex: none;
    margin-left: var(--space-3);
    color: var(--text-faint);
    font-size: var(--text-xs);
  }
  .save.problem {
    color: var(--err);
  }
  .spacer {
    flex: 1;
  }
  .button {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 6px;
    height: 32px;
    padding: 0 var(--space-3);
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--text);
    font-size: var(--text-sm);
    cursor: pointer;
  }
  .button:hover {
    background: var(--bg-hover);
  }
  .button.primary {
    margin-left: 6px;
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 550;
  }
  .button.primary:hover {
    background: var(--accent-strong);
  }
  .embed-wrap {
    position: relative;
  }
  .embed-help {
    position: absolute;
    z-index: 20;
    top: calc(100% + 6px);
    right: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    width: min(360px, 86vw);
    padding: var(--space-3);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--bg-raised);
    box-shadow: var(--shadow);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
  .embed-help .title {
    color: var(--text);
    font-weight: 600;
  }
  .embed-help .sample {
    padding: 0 3px;
    border-radius: 4px;
    background: var(--code-bg);
    color: var(--text);
    font-size: 0.92em;
    white-space: nowrap;
  }
  .embed-help .code {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .embed-help code {
    flex: 1;
    min-width: 0;
    padding: 6px 8px;
    overflow-x: auto;
    border-radius: var(--radius-sm);
    background: var(--code-bg);
    color: var(--text);
    white-space: nowrap;
  }
  /* The tools float over the canvas in one capsule. */
  .toolbar {
    z-index: 2;
    display: flex;
    grid-row: 2;
    grid-column: 1;
    align-self: end;
    justify-self: center;
    gap: 2px;
    max-width: calc(100% - 24px);
    margin-bottom: 16px;
    padding: 4px 8px;
    overflow: auto;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: color-mix(in srgb, var(--bg-raised) 82%, transparent);
    box-shadow: var(--shadow);
    backdrop-filter: blur(18px) saturate(1.6);
    scrollbar-width: none;
  }
  .tool {
    display: grid;
    padding: 0;
    border: none;
    background: none;
    flex: none;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    color: var(--text-muted);
  }
  .tool:hover:not(:disabled) {
    background: var(--bg-hover);
    color: var(--text);
  }
  .tool.on {
    background: var(--accent-soft);
    color: var(--text);
  }
  .tool:disabled {
    opacity: 0.4;
  }
  /* A small corner mark: more tools behind this button. */
  .tool.more {
    position: relative;
  }
  .tool.more::after {
    position: absolute;
    right: 4px;
    bottom: 4px;
    border-right: 4px solid currentColor;
    border-top: 4px solid transparent;
    content: '';
    opacity: 0.7;
  }
  .tool.more[aria-expanded='true']::after {
    display: none;
  }
  .more-shapes {
    display: flex;
    flex: none;
    gap: 2px;
    border-radius: 999px;
    background: var(--bg-hover);
  }
  .sep {
    flex: none;
    width: 1px;
    margin: var(--space-1) var(--space-1);
    background: var(--line);
  }
  .stage {
    position: relative;
    grid-row: 2;
    grid-column: 1;
    min-width: 0;
    overflow: hidden;
    background: var(--bg);
    outline: none;
    touch-action: none;
    user-select: none;
  }
  .stage.grid {
    background-image: radial-gradient(circle, var(--line-strong) 1px, transparent 1.4px);
    background-position: var(--gx) var(--gy);
    background-size: var(--grid) var(--grid);
  }
  .canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    cursor: default;
  }
  .tool-rect .canvas,
  .tool-ellipse .canvas,
  .tool-diamond .canvas,
  .tool-triangle .canvas,
  .tool-hexagon .canvas,
  .tool-parallelogram .canvas,
  .tool-cylinder .canvas,
  .tool-star .canvas,
  .tool-cloud .canvas,
  .tool-line .canvas,
  .tool-arrow .canvas,
  .tool-pen .canvas,
  .tool-frame .canvas {
    cursor: crosshair;
  }
  .tool-text .canvas {
    cursor: text;
  }
  .tool-hand .canvas,
  .space .canvas {
    cursor: grab;
  }
  .panning .canvas {
    cursor: grabbing;
  }
  .loading {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    color: var(--text-faint);
  }
  .overlay rect,
  .overlay circle {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1;
  }
  .overlay .outline {
    stroke-dasharray: 4 3;
    stroke-opacity: 0.7;
  }
  .overlay .handle {
    fill: var(--bg);
    stroke-width: 1.5;
  }
  .h-nw,
  .h-se {
    cursor: nwse-resize;
  }
  .h-ne,
  .h-sw {
    cursor: nesw-resize;
  }
  .h-n,
  .h-s {
    cursor: ns-resize;
  }
  .h-e,
  .h-w {
    cursor: ew-resize;
  }
  .overlay .label {
    fill: transparent;
    stroke-dasharray: 3 3;
    stroke-opacity: 0.7;
    cursor: move;
  }
  .overlay .handle.end,
  .overlay .handle.point {
    cursor: move;
  }
  .overlay .handle.point,
  .overlay .handle.segment {
    fill: var(--accent);
    stroke: var(--bg);
  }
  .overlay .handle.add {
    stroke-opacity: 0.8;
    cursor: copy;
  }
  .overlay .handle.segment {
    cursor: ew-resize;
  }
  .overlay .handle.segment.level {
    cursor: ns-resize;
  }
  .overlay .hint {
    stroke: var(--accent-2);
    stroke-width: 2;
  }
  .overlay .stick {
    stroke: var(--accent);
    stroke-width: 1;
  }
  .overlay .handle.turn {
    cursor: grab;
  }
  .overlay .turn-hint {
    fill: var(--accent);
    font-family: var(--font-ui);
    font-variant-numeric: tabular-nums;
    font-weight: 600;
    paint-order: stroke;
    stroke: var(--bg);
    stroke-width: 3px;
    stroke-linejoin: round;
    pointer-events: none;
  }
  .overlay .dock {
    fill: var(--accent-2);
    stroke: var(--bg);
    stroke-width: 1.5;
  }
  .overlay .dock.middle {
    fill: none;
    stroke: var(--accent-2);
    stroke-width: 2;
  }
  .overlay .scope {
    stroke-dasharray: 6 4;
    stroke-opacity: 0.6;
  }
  .overlay .marquee {
    fill: var(--accent-soft);
    fill-opacity: 0.4;
    stroke-dasharray: 4 3;
  }
  .text-edit {
    position: absolute;
    top: var(--y);
    left: var(--x);
    width: var(--w);
    min-width: 20px;
    height: var(--h);
    padding: 0;
    overflow: hidden;
    border: none;
    outline: 1px dashed var(--accent);
    background: transparent;
    color: var(--ink);
    font-family: var(--family);
    font-size: var(--size) !important;
    line-height: 1.25;
    text-align: var(--align);
    white-space: pre;
    resize: none;
    transform: rotate(var(--turn));
    transform-origin: var(--ox) var(--oy);
  }
  .zoom {
    position: absolute;
    top: 0;
    right: var(--space-3);
    display: flex;
    align-items: center;
  }
  .zoom button {
    display: grid;
    padding: 0 var(--space-1);
    border: none;
    background: none;
    place-items: center;
    min-width: 30px;
    height: 30px;
    border-radius: var(--radius-sm);
    color: var(--text-muted);
    font-size: var(--text-xs);
  }
  .zoom button:hover {
    background: var(--bg-hover);
    color: var(--text);
  }
  .zoom .pct {
    min-width: 52px;
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 760px) {
    .drawing-editor {
      grid-template-rows: auto minmax(0, 1fr) auto;
      grid-template-columns: minmax(0, 1fr);
    }
    .workspace > :global(aside) {
      grid-row: 3;
      grid-column: 1;
    }
    header {
      padding: 0 var(--space-3);
    }
    /* Above the capsule that turns the pages. */
    .toolbar {
      margin-bottom: 70px;
    }
    :global(.full) .toolbar {
      margin-bottom: 16px;
    }
  }
  /* A narrow canvas keeps the icons of the buttons only. */
  @container canvas (max-width: 660px) {
    header .label {
      display: none;
    }
  }
</style>
