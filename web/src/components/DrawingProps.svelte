<script lang="ts">
  // The properties panel of the drawing editor: the look of the selected
  // elements (or of the next one drawn), their order, and the drawing's
  // own options.
  import Icon from './Icon.svelte'
  import { COLORS } from '../lib/drawing/colors'
  import { type AlignTo, FONTS, FONT_SIZES, HEADS, LINE_PATHS, type LinePath, STROKE_WIDTHS, type Order } from '../lib/drawing/scene'
  import { type Style, type StyleKey, type VAlign, VALIGNS } from '../lib/drawing/style'
  import { strings } from '../lib/strings'

  /** How a line runs: two straight pieces, a curve, right angles. */
  const COURSE_ICONS: Record<LinePath, string> = {
    straight: 'M4 18.5 10.5 7.5l9.5 6',
    curved: 'M4 18.5C5 10.5 12 5 20 6.5',
    elbow: 'M4.5 18.5h7.5v-13h7.5',
  }
  // Two lines of text in a box.
  const VALIGN_ICONS: Record<VAlign, string> = {
    top: 'M4.5 4.5h15v15h-15zM8 8h8M8 11h5',
    middle: 'M4.5 4.5h15v15h-15zM8 10.5h8M8 13.5h5',
    bottom: 'M4.5 4.5h15v15h-15zM8 13h8M8 16h5',
  }

  let {
    style,
    keys,
    hasSelection,
    sketchy,
    grid,
    units,
    grouped,
    locked,
    lockedCount,
    frame,
    angle,
    labelAngle,
    onstyle,
    onangle,
    onorder,
    onduplicate,
    ondelete,
    onsketchy,
    ongrid,
    onalign,
    ondistribute,
    ongroup,
    onungroup,
    onlock,
    onunlockall,
    onframe,
    onremoveframe,
  }: {
    /** What the panel shows: the first selected element's look, or the next element's. */
    style: Style
    /** What applies to the selection (or the tool). */
    keys: ReadonlySet<StyleKey>
    hasSelection: boolean
    sketchy: boolean
    grid: boolean
    /** How many groups or single elements are selected. */
    units: number
    /** Something selected is a group. */
    grouped: boolean
    /** Everything selected is locked. */
    locked: boolean
    /** Locked elements in the drawing. */
    lockedCount: number
    /** A single frame is selected. */
    frame: boolean
    /** How far the selection is turned (its first element), or null when nothing selected turns. */
    angle: number | null
    /** Only labels of lines turn. */
    labelAngle: boolean
    onstyle: (patch: Partial<Style>) => void
    /** Turns to an angle, or by what a function makes of each one's angle. */
    onangle: (deg: number | ((now: number) => number)) => void
    onorder: (order: Order) => void
    onduplicate: () => void
    ondelete: () => void
    onsketchy: (on: boolean) => void
    ongrid: (on: boolean) => void
    onalign: (to: AlignTo) => void
    ondistribute: (axis: 'x' | 'y') => void
    ongroup: () => void
    onungroup: () => void
    onlock: () => void
    onunlockall: () => void
    onframe: () => void
    onremoveframe: () => void
  } = $props()

  const s = strings.drawing
  const ALIGNS: readonly AlignTo[] = ['left', 'center', 'right', 'top', 'middle', 'bottom']
</script>

<aside class="props" aria-label={s.properties}>
  {#if keys.has('stroke')}
    <fieldset>
      <legend>{s.stroke}</legend>
      <div class="swatches">
        {#each COLORS as c (c)}
          <button
            type="button"
            class="swatch line-{c}"
            class:on={style.stroke === c}
            title={s.color(c)}
            aria-label={s.color(c)}
            aria-pressed={style.stroke === c}
            onclick={() => onstyle({ stroke: c })}
          ></button>
        {/each}
      </div>
    </fieldset>
  {/if}

  {#if keys.has('fill')}
    <fieldset>
      <legend>{s.fill}</legend>
      <div class="swatches">
        <button
          type="button"
          class="swatch none"
          class:on={style.fill === 'none'}
          title={s.noFill}
          aria-label={s.noFill}
          aria-pressed={style.fill === 'none'}
          onclick={() => onstyle({ fill: 'none' })}
        ></button>
        {#each COLORS as c (c)}
          <button
            type="button"
            class="swatch tint-{c}"
            class:on={style.fill === c}
            title={s.color(c)}
            aria-label={`${s.fill}: ${s.color(c)}`}
            aria-pressed={style.fill === c}
            onclick={() => onstyle({ fill: c })}
          ></button>
        {/each}
      </div>
    </fieldset>
  {/if}

  {#if keys.has('width')}
    <fieldset>
      <legend>{s.width}</legend>
      <div class="row">
        {#each STROKE_WIDTHS as w (w)}
          <button type="button" class="opt" class:on={style.width === w} title={s.widths[w]} aria-label={s.widths[w]} aria-pressed={style.width === w} onclick={() => onstyle({ width: w })}>
            <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16" stroke-width={w + 0.5} /></svg>
          </button>
        {/each}
      </div>
    </fieldset>
  {/if}

  {#if keys.has('dash')}
    <fieldset>
      <legend>{s.dash}</legend>
      <div class="row">
        {#each ['solid', 'dashed', 'dotted'] as const as d (d)}
          <button type="button" class="opt" class:on={style.dash === d} title={s.dashes[d]} aria-label={s.dashes[d]} aria-pressed={style.dash === d} onclick={() => onstyle({ dash: d })}>
            <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 12h18" stroke-width="2" stroke-dasharray={d === 'dashed' ? '5 3' : d === 'dotted' ? '0 4' : 'none'} />
            </svg>
          </button>
        {/each}
        {#if keys.has('rounded')}
          <button type="button" class="opt" class:on={style.rounded} title={s.rounded} aria-label={s.rounded} aria-pressed={style.rounded} onclick={() => onstyle({ rounded: !style.rounded })}>
            <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19V11a6 6 0 0 1 6-6h8" stroke-width="2" /></svg>
          </button>
        {/if}
        {#if keys.has('flip')}
          <button type="button" class="opt" class:on={style.flip} title={s.flip} aria-label={s.flip} aria-pressed={style.flip} onclick={() => onstyle({ flip: !style.flip })}>
            <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 12h17M12 3.5l4.5 5h-9zM7.5 15.5h9l-4.5 5z" stroke-width="1.6" stroke-linejoin="round" /></svg>
          </button>
        {/if}
      </div>
    </fieldset>
  {/if}

  {#if angle !== null}
    {@const legend = labelAngle ? s.labelAngle : s.angle}
    <fieldset>
      <legend>{legend}</legend>
      <div class="row">
        <label class="angle">
          <input
            type="number"
            inputmode="decimal"
            step="1"
            value={Math.round(angle * 100) / 100}
            aria-label={legend}
            onchange={(e) => {
              const v = e.currentTarget.valueAsNumber
              if (Number.isFinite(v)) onangle(v)
            }}
          />
          <span aria-hidden="true">°</span>
        </label>
        <button type="button" class="opt" title={s.turnLeft} aria-label={s.turnLeft} onclick={() => onangle((now) => now - 90)}>
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 4.5v5h5M4.8 9.5A7.5 7.5 0 1 1 6.2 17.5" stroke-width="1.8" stroke-linejoin="round" /></svg>
        </button>
        <button type="button" class="opt" title={s.turnRight} aria-label={s.turnRight} onclick={() => onangle((now) => now + 90)}>
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 4.5v5h-5M19.2 9.5A7.5 7.5 0 1 0 17.8 17.5" stroke-width="1.8" stroke-linejoin="round" /></svg>
        </button>
      </div>
      <p class="explain">{labelAngle ? s.labelAngleTip : s.angleTip}</p>
    </fieldset>
  {/if}

  {#if keys.has('startHead')}
    <fieldset>
      <legend>{s.ends}</legend>
      <div class="selects">
        <label>
          <span>{s.startHead}</span>
          <select value={style.startHead} onchange={(e) => onstyle({ startHead: e.currentTarget.value as Style['startHead'] })}>
            {#each HEADS as h (h)}<option value={h}>{s.heads[h]}</option>{/each}
          </select>
        </label>
        <label>
          <span>{s.endHead}</span>
          <select value={style.endHead} onchange={(e) => onstyle({ endHead: e.currentTarget.value as Style['endHead'] })}>
            {#each HEADS as h (h)}<option value={h}>{s.heads[h]}</option>{/each}
          </select>
        </label>
      </div>
    </fieldset>
  {/if}

  {#if keys.has('path')}
    <fieldset>
      <legend>{s.course}</legend>
      <div class="row">
        {#each LINE_PATHS as c (c)}
          <button type="button" class="opt" class:on={style.path === c} title={s.courses[c]} aria-label={s.courses[c]} aria-pressed={style.path === c} onclick={() => onstyle({ path: c })}>
            <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d={COURSE_ICONS[c]} stroke-width="2" stroke-linejoin="round" /></svg>
          </button>
        {/each}
      </div>
      {#if hasSelection}<p class="explain">{s.courseTip[style.path]}</p>{/if}
    </fieldset>
  {/if}

  {#if keys.has('font')}
    <fieldset>
      <legend>{s.font}</legend>
      <div class="row">
        {#each FONTS as f (f)}
          <button type="button" class="opt font-{f}" class:on={style.font === f} aria-pressed={style.font === f} onclick={() => onstyle({ font: f })}>{s.fonts[f]}</button>
        {/each}
      </div>
      <div class="row">
        {#each FONT_SIZES as z (z)}
          <button type="button" class="opt" class:on={style.size === z} title={s.sizeNames[z]} aria-label={s.sizeNames[z]} aria-pressed={style.size === z} onclick={() => onstyle({ size: z })}>{s.sizes[z]}</button>
        {/each}
      </div>
      {#if keys.has('align')}
        <div class="row">
          {#each ['left', 'center', 'right'] as const as a (a)}
            <button type="button" class="opt" class:on={style.align === a} title={s.aligns[a]} aria-label={s.aligns[a]} aria-pressed={style.align === a} onclick={() => onstyle({ align: a })}>
              <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
                <path d={a === 'left' ? 'M5 7h14M5 12h9M5 17h12' : a === 'right' ? 'M5 7h14M10 12h9M7 17h12' : 'M5 7h14M7.5 12h9M6 17h12'} stroke-width="1.7" />
              </svg>
            </button>
          {/each}
        </div>
      {/if}
      {#if keys.has('valign')}
        <div class="row">
          {#each VALIGNS as v (v)}
            <button type="button" class="opt" class:on={style.valign === v} title={s.valigns[v]} aria-label={s.valigns[v]} aria-pressed={style.valign === v} onclick={() => onstyle({ valign: v })}>
              <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d={VALIGN_ICONS[v]} stroke-width="1.7" stroke-linejoin="round" /></svg>
            </button>
          {/each}
        </div>
      {/if}
    </fieldset>
  {/if}

  {#if units > 1 || grouped}
    <fieldset>
      <legend>{s.arrange}</legend>
      {#if units > 1}
        <div class="row">
          {#each ALIGNS as a (a)}
            <button type="button" class="opt" title={s.alignTo[a]} aria-label={s.alignTo[a]} onclick={() => onalign(a)}><Icon name="align-{a}" size={18} /></button>
          {/each}
        </div>
      {/if}
      <div class="row">
        {#if units > 1}
          <button type="button" class="opt" title={s.distributeX} aria-label={s.distributeX} disabled={units < 3} onclick={() => ondistribute('x')}><Icon name="distribute-x" size={18} /></button>
          <button type="button" class="opt" title={s.distributeY} aria-label={s.distributeY} disabled={units < 3} onclick={() => ondistribute('y')}><Icon name="distribute-y" size={18} /></button>
          <button type="button" class="opt" title={s.group} aria-label={s.group} onclick={ongroup}><Icon name="group-elements" size={18} /></button>
        {/if}
        {#if grouped}
          <button type="button" class="opt" title={s.ungroup} aria-label={s.ungroup} onclick={onungroup}><Icon name="ungroup-elements" size={18} /></button>
        {/if}
      </div>
    </fieldset>
  {/if}

  {#if hasSelection}
    <fieldset>
      <legend>{s.layers}</legend>
      <div class="row">
        <button type="button" class="opt" title={s.toBack} aria-label={s.toBack} onclick={() => onorder('back')}><Icon name="to-back" size={18} /></button>
        <button type="button" class="opt" title={s.backward} aria-label={s.backward} onclick={() => onorder('backward')}><Icon name="backward" size={18} /></button>
        <button type="button" class="opt" title={s.forward} aria-label={s.forward} onclick={() => onorder('forward')}><Icon name="forward" size={18} /></button>
        <button type="button" class="opt" title={s.toFront} aria-label={s.toFront} onclick={() => onorder('front')}><Icon name="to-front" size={18} /></button>
      </div>
      <div class="row">
        <button type="button" class="opt" title={s.duplicate} aria-label={s.duplicate} onclick={onduplicate}><Icon name="copy" size={18} /></button>
        <button type="button" class="opt" class:on={locked} title={locked ? s.unlock : s.lock} aria-label={s.lock} aria-pressed={locked} onclick={onlock}>
          <Icon name={locked ? 'lock' : 'unlock'} size={18} />
        </button>
        <button type="button" class="opt" title={s.frameSelection} aria-label={s.frameSelection} onclick={onframe}><Icon name="frame" size={18} /></button>
        {#if frame}
          <button type="button" class="opt" title={s.removeFrame} aria-label={s.removeFrame} onclick={onremoveframe}><Icon name="ungroup-elements" size={18} /></button>
        {/if}
        <button type="button" class="opt danger" title={s.delete} aria-label={s.delete} onclick={ondelete}><Icon name="trash" size={18} /></button>
      </div>
    </fieldset>
  {/if}

  <fieldset>
    <legend>{s.drawingOptions}</legend>
    <label class="toggle">
      <input type="checkbox" checked={sketchy} onchange={(e) => onsketchy(e.currentTarget.checked)} />
      <Icon name="sketch" size={16} />
      {s.sketchy}
    </label>
    <label class="toggle">
      <input type="checkbox" checked={grid} onchange={(e) => ongrid(e.currentTarget.checked)} />
      <Icon name="grid" size={16} />
      {s.grid}
    </label>
    {#if lockedCount > 0 && !hasSelection}
      <div class="row">
        <button type="button" class="opt wide" onclick={onunlockall}>
          <Icon name="unlock" size={18} />
          {s.unlockAll(lockedCount)}
        </button>
      </div>
    {/if}
  </fieldset>
</aside>

<style>
  .props {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    width: 212px;
    padding: var(--space-3);
    overflow: auto;
    border-left: 1px solid var(--line);
    background: var(--bg-raised);
  }
  fieldset {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-width: 0;
    padding: 0;
    border: none;
  }
  legend {
    margin-bottom: var(--space-1);
    padding: 0;
    color: var(--text-muted);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .explain {
    margin: 0;
    color: var(--text-faint);
    font-size: var(--text-xs);
    line-height: 1.4;
  }
  .swatches {
    display: grid;
    grid-template-columns: repeat(6, 26px);
    gap: 6px;
  }
  .swatch {
    padding: 0;
    width: 26px;
    height: 26px;
    border: 1px solid var(--line-strong);
    border-radius: 50%;
  }
  .swatch.on {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }
  .swatch.none {
    background: linear-gradient(135deg, transparent 45%, var(--err) 45% 55%, transparent 55%), var(--bg);
  }
  .line-ink { background: var(--text); }
  .line-gray { background: var(--draw-gray); }
  .line-red { background: var(--draw-red); }
  .line-orange { background: var(--draw-orange); }
  .line-yellow { background: var(--draw-yellow); }
  .line-green { background: var(--draw-green); }
  .line-teal { background: var(--draw-teal); }
  .line-blue { background: var(--draw-blue); }
  .line-violet { background: var(--draw-violet); }
  .line-pink { background: var(--draw-pink); }
  .tint-ink { background: var(--bg-sunken); }
  .tint-gray { background: var(--draw-gray-fill); }
  .tint-red { background: var(--draw-red-fill); }
  .tint-orange { background: var(--draw-orange-fill); }
  .tint-yellow { background: var(--draw-yellow-fill); }
  .tint-green { background: var(--draw-green-fill); }
  .tint-teal { background: var(--draw-teal-fill); }
  .tint-blue { background: var(--draw-blue-fill); }
  .tint-violet { background: var(--draw-violet-fill); }
  .tint-pink { background: var(--draw-pink-fill); }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }
  .opt {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-1);
    min-width: 34px;
    height: 32px;
    padding: 0 var(--space-2);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--bg);
    color: var(--text);
    font-size: var(--text-sm);
  }
  .opt svg {
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
  }
  .opt:hover:not(:disabled) {
    background: var(--bg-hover);
  }
  .opt:disabled {
    opacity: 0.4;
  }
  .opt.on {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .opt.wide {
    flex: 1;
  }
  .opt.danger:hover {
    color: var(--err);
  }
  .font-sans {
    font-family: var(--font-ui);
  }
  .font-serif {
    font-family: var(--font-serif);
  }
  .font-mono {
    font-family: var(--font-mono);
  }
  .selects {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-2);
  }
  .selects label {
    display: flex;
    flex-direction: column;
    gap: 2px;
    color: var(--text-muted);
    font-size: var(--text-xs);
  }
  select {
    height: 30px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--bg);
    color: var(--text);
    font-size: var(--text-sm);
  }
  .angle {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
  .angle input {
    width: 68px;
    height: 32px;
    padding: 0 var(--space-2);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--bg);
    color: var(--text);
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
  }
  .toggle {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--text-sm);
    cursor: pointer;
  }
  @media (max-width: 760px) {
    .props {
      flex-direction: row;
      width: auto;
      max-height: 40vh;
      overflow-x: auto;
      border-top: 1px solid var(--line);
      border-left: none;
    }
    fieldset {
      flex: none;
    }
  }
</style>
