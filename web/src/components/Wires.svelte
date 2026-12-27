<script lang="ts">
  // The lines between the columns: from what leads to the view into its
  // title, and from places in it to the rows on the right. The columns say
  // what belongs together with data attributes:
  //   data-wire-in          a row on the left that leads to the title
  //   data-wire-list        the list on the left, moved to the title's height
  //   data-wire-title       the title (as wide as the text)
  //   data-wire-from="key"  a place in the middle that leads to …
  //   data-wire-out="key"   … this row on the right, moved next to it
  //   data-wire-fixed       (on such a row) it stays where it is
  // For a note the places are its synapses, found by the caller (anchors).
  import { app } from '../lib/state/app.svelte'
  import { router } from '../lib/router.svelte'
  import { cssVars } from '../lib/actions'
  import { settings } from '../lib/state/settings.svelte'
  import { bend, level, spread, wall } from '../lib/wires'

  interface Line {
    d: string
    kind: string
  }
  interface Knob {
    x: number
    y: number
    kind: string
    left: boolean
  }

  let {
    root,
    anchors,
    title,
    keep = false,
    columns = '',
  }: {
    /** The element holding the three columns. */
    root: HTMLElement
    /** Heights (in the window) of the places behind each key; by default from data-wire-from. */
    anchors?: () => Map<string, number[]>
    /** The title's box (in the window), when it is not marked with data-wire-title. */
    title?: () => { left: number; right: number; y: number; scrolled: number } | null
    /** Rows stay in view when their place is scrolled away (otherwise they go with it). */
    keep?: boolean
    /** Changes when a column comes or goes: then the others are watched anew. */
    columns?: string
  } = $props()

  let size = $state.raw({ w: 0, h: 0 })
  let lines = $state.raw<Line[]>([])
  let knobs = $state.raw<Knob[]>([])
  let walls = $state.raw<{ d: string; lips: { x: number; y: number; kind: string }[] }[]>([])

  /** When line i carries its impulses: spread out, and never in step for long. */
  const beat = (i: number) => ({ '--every': `${6 + ((i * 1.7) % 3)}s`, '--after': `${1 + ((i * 2.3) % 6)}s` })

  const TOP = 110
  const ROW = 30

  function titleBox(middle: Element) {
    const el = middle.querySelector<HTMLElement>('[data-wire-title]')
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { left: r.left, right: r.right, y: r.top + Math.min(r.height / 2, 20), scrolled: scrollOf(el) }
  }

  function scrollOf(el: HTMLElement): number {
    let sum = 0
    for (let p = el.parentElement; p && p !== root; p = p.parentElement) sum += p.scrollTop
    return sum
  }

  function marked(middle: Element): Map<string, number[]> {
    const out = new Map<string, number[]>()
    for (const el of middle.querySelectorAll<HTMLElement>('[data-wire-from]')) {
      const r = el.getBoundingClientRect()
      const key = el.dataset.wireFrom!
      out.set(key, [...(out.get(key) ?? []), r.top + Math.min(r.height / 2, 18)])
    }
    return out
  }

  function measure() {
    const [left, middle, right] = ['.col-left', '.col-main', '.col-right'].map((s) => root.querySelector<HTMLElement>(`:scope > ${s}`))
    if (!middle) return
    const o = root.getBoundingClientRect()
    const m = middle.getBoundingClientRect()
    const h = o.height
    const t = title ? title() : titleBox(middle)
    const newLines: Line[] = []
    const newKnobs: Knob[] = []
    const newWalls: typeof walls = []

    if (left) {
      const x = m.left - o.left
      const list = left.querySelector<HTMLElement>('[data-wire-list]')
      if (list && t) list.style.top = `${Math.max(t.y - o.top + t.scrolled - ROW / 2, 96)}px`
      const crossings: { x: number; y: number; kind: string }[] = []
      const rows = t ? [...left.querySelectorAll<HTMLElement>('[data-wire-in]')] : []
      const bounds = list?.getBoundingClientRect()
      const shown = rows.filter((row) => {
        const r = row.getBoundingClientRect()
        return !bounds || (r.top >= bounds.top - 2 && r.bottom <= bounds.bottom + 2)
      })
      const middleOf = (row: HTMLElement) => {
        const r = row.getBoundingClientRect()
        return r.top - o.top + r.height / 2
      }
      const ty = t ? level(Math.max(t.y - o.top, -40), shown.map(middleOf)) : 0
      const knob = t ? t.left - o.left - 14 : 0
      const lane = Math.max(knob - 44, x + 16)
      for (const row of shown) {
        const y = middleOf(row)
        const end = (row.querySelector('[data-wire-end]') ?? row).getBoundingClientRect().right - o.left
        newLines.push({ d: bend(Math.min(end + 10, x - 8), y, lane, ty, knob - 3), kind: 'in' })
        crossings.push({ x, y, kind: 'in' })
      }
      if (crossings.length) newKnobs.push({ x: knob, y: ty, kind: 'in', left: true })
      newWalls.push({ d: wall(x, h, crossings.map((c) => c.y)), lips: crossings })
    }

    if (right) {
      const x = right.getBoundingClientRect().left - o.left
      const crossings: { x: number; y: number; kind: string }[] = []
      const rows = [...right.querySelectorAll<HTMLElement>('[data-wire-out]')]
      if (rows.length) {
        const at = anchors ? anchors() : marked(middle)
        const places = rows.map((row) => (at.get(row.dataset.wireOut!) ?? []).map((y) => y - o.top))
        const sizes = rows.map((row) => row.offsetHeight)
        // The last row's further lines need room below its first one.
        const max = h - 24 - Math.max(sizes.at(-1)! - ROW, 0)
        let ys: (number | null)[] | null
        if (keep) {
          let last = TOP
          ys = spread(places.map((p) => (last = p[0] ?? last)), sizes, TOP, max)
        } else {
          const seen = rows.map((_, i) => i).filter((i) => places[i]!.length && places[i]![0]! >= 40 && places[i]![0]! <= max)
          const placed = spread(seen.map((i) => places[i]![0]!), seen.map((i) => sizes[i]!), 40, max)
          ys = placed && rows.map((_, i) => (seen.includes(i) ? placed[seen.indexOf(i)]! : null))
        }
        right.classList.toggle('stacked', ys === null)
        const from = Math.min((t ? t.right : m.right) - o.left + 20, x - 34)
        const lane = Math.min(from + 22, x - 14)
        // First every row to its place, then the lines: those of one place begin together.
        const heights = rows.map((row, i) => {
          const y = ys?.[i] ?? null
          row.classList.toggle('away', ys !== null && y === null)
          const fixed = row.hasAttribute('data-wire-fixed')
          row.style.top = y === null || fixed ? '' : `${y - ROW / 2}px`
          return y === null ? null : fixed ? row.getBoundingClientRect().top - o.top + ROW / 2 : y
        })
        const inView = places.map((ps) => [...new Set(ps.map((v) => Math.round(Math.min(Math.max(v, -40), h + 40))))])
        const begin = (p: number) => level(p, heights.filter((Y, i): Y is number => Y !== null && inView[i]!.includes(p)))
        rows.forEach((row, i) => {
          const Y = heights[i]!
          if (Y === null) return
          const kind = row.dataset.wireKind || 'out'
          for (const p of inView[i]!) newLines.push({ d: bend(from, begin(p), lane, Y, x + 37), kind })
          if (places[i]!.length) {
            newKnobs.push({ x: x + 40, y: Y, kind, left: false })
            crossings.push({ x, y: Y, kind })
          }
        })
      }
      newWalls.push({ d: wall(x, h, crossings.map((c) => c.y)), lips: crossings })
    }
    size = { w: o.width, h }
    lines = newLines
    knobs = newKnobs
    walls = newWalls
  }

  let frame = 0
  function schedule() {
    frame ||= requestAnimationFrame(() => {
      frame = 0
      measure()
    })
  }

  // Measured again when anything in the columns changes, scrolls or resizes.
  $effect(() => {
    const el = root
    void anchors
    void title
    void columns
    const cols = [...el.querySelectorAll<HTMLElement>(':scope > .col')]
    const changes = new MutationObserver(schedule)
    const sizes = new ResizeObserver(schedule)
    sizes.observe(el)
    for (const c of cols) {
      changes.observe(c, { childList: true, subtree: true, characterData: true })
      sizes.observe(c)
    }
    el.addEventListener('scroll', schedule, { capture: true, passive: true })
    // Pictures and fonts change heights without changing the page.
    el.addEventListener('load', schedule, { capture: true })
    void document.fonts?.ready.then(schedule)
    schedule()
    return () => {
      changes.disconnect()
      sizes.disconnect()
      el.removeEventListener('scroll', schedule, { capture: true })
      el.removeEventListener('load', schedule, { capture: true })
      cancelAnimationFrame(frame)
      frame = 0
      for (const row of el.querySelectorAll<HTMLElement>('[data-wire-out], [data-wire-list]')) row.style.top = ''
      for (const c of cols) c.classList.remove('stacked')
    }
  })
</script>

<svg class="wires" width={size.w} height={size.h} viewBox="0 0 {size.w || 1} {size.h || 1}" aria-hidden="true">
  {#each walls as w, i (i)}
    <path class="wall" d={w.d} />
    {#each w.lips as l, j (j)}
      <path class="lip {l.kind}" d="M{l.x} {l.y - 9}v2M{l.x} {l.y + 7}v2" />
    {/each}
  {/each}
  <!-- When something else opens, every line grows from its own beginning. -->
  {#key `${router.view} ${app.note?.path}`}
    <g class="drawn">
      {#each lines as l, i (i)}
        <path class={l.kind} d={l.d} pathLength={l.kind === 'missing' || l.kind === 'pending' ? undefined : 1} />
      {/each}
    </g>
  {/key}
  <!-- Each line carries an impulse in its own time. None goes where there is
       no note yet. -->
  {#each lines as l, i (i)}
    {#if l.kind !== 'missing' && l.kind !== 'pending'}
      <path class="impulse" pathLength="100" d={l.d} use:cssVars={beat(i)} />
    {/if}
  {/each}
  {#each knobs as k, i (i)}
    <circle class={k.kind} cx={k.x} cy={k.y} r="3.5" />
  {/each}
</svg>

<style>
  .wires {
    position: absolute;
    z-index: 2;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }
  .drawn path {
    animation: grow 0.6s ease-out;
  }
  @keyframes grow {
    from {
      stroke-dasharray: 1 1;
      stroke-dashoffset: 1;
    }
    to {
      stroke-dasharray: 1 1;
      stroke-dashoffset: 0;
    }
  }
  /* Dashed ones have no length to grow: they come softly. */
  .drawn path:is(.missing, .pending) {
    animation-name: come;
  }
  @keyframes come {
    from {
      opacity: 0;
    }
  }
  path {
    fill: none;
    stroke: var(--accent);
    stroke-width: var(--wire);
  }
  circle {
    r: var(--knob);
    fill: var(--accent);
    stroke: var(--accent);
    stroke-width: var(--wire);
  }
  .wall {
    stroke: var(--line);
    stroke-width: 1.2;
  }
  .lip {
    stroke-width: 4;
    stroke-linecap: round;
  }
  /* A synapse without a note: dashed, with an open end. */
  path.missing {
    stroke: var(--accent-2);
    stroke-dasharray: 3 3;
  }
  path.lip.missing {
    stroke-dasharray: none;
  }
  circle.missing {
    fill: var(--bg-raised);
    stroke: var(--accent-2);
    stroke-width: 1.4;
  }
  /* One that is being typed. */
  path.pending {
    stroke-dasharray: 3 3;
  }
  circle.pending {
    fill: var(--bg-raised);
    stroke: var(--accent);
    stroke-width: 1.4;
  }
</style>
