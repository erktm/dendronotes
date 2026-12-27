<script lang="ts">
  // The edge of a column beside the view: dragging it changes the width, a
  // double-click resets it. A list pulled together closes (onclose); others
  // only get narrow. The arrow keys move it, too, and Enter closes.
  import { NARROWEST } from '../lib/columns'
  import type { Side } from '../lib/columns'
  import { layout } from '../lib/state/layout.svelte'
  import { strings } from '../lib/strings'

  let { side, name, onclose }: { side: Side; name: string; onclose?: () => void } = $props()

  const STEP = 16
  let from: { x: number; width: number } | null = $state(null)

  function down(e: PointerEvent) {
    if (e.button !== 0) return
    // Dragging selects no text.
    e.preventDefault()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    from = { x: e.clientX, width: layout[side] }
  }

  function move(e: PointerEvent) {
    if (!from) return
    const by = side === 'left' ? e.clientX - from.x : from.x - e.clientX
    layout.pull(side, from.width + by, !!onclose)
  }

  function up(e: PointerEvent) {
    if (!from) return
    from = null
    // The focus is for the keyboard: after a drag no mark stays behind.
    ;(e.currentTarget as HTMLElement).blur()
    if (!layout.release()) onclose?.()
  }

  function key(e: KeyboardEvent) {
    if (e.key === 'Enter' && onclose) onclose()
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const wider = (e.key === 'ArrowRight') === (side === 'left')
      layout.pull(side, layout[side] + (wider ? STEP : -STEP), false)
      layout.release()
    } else return
    e.preventDefault()
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  class="edge {side}"
  class:held={from !== null}
  role="separator"
  aria-orientation="vertical"
  aria-label={strings.flow.width(name)}
  aria-valuenow={layout[side]}
  aria-valuemin={NARROWEST}
  title={strings.flow.widthHint}
  tabindex="0"
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={up}
  ondblclick={() => layout.resetWidth(side)}
  onkeydown={key}
></div>

<style>
  .edge {
    position: absolute;
    z-index: 4;
    top: 0;
    bottom: 0;
    width: 9px;
    outline: none;
    cursor: col-resize;
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
  }
  .left {
    left: calc(var(--left-width) - 5px);
  }
  .right {
    right: calc(var(--right-width) - 5px);
  }
  /* The line itself shows when the mouse rests on it. */
  .edge::after {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 3px;
    width: 2px;
    background: var(--line-strong);
    content: '';
    opacity: 0;
    transition: opacity 0.15s 0.1s;
  }
  .edge:hover::after,
  .edge.held::after,
  .edge:focus-visible::after {
    opacity: 1;
  }
  .edge:focus-visible:not(.held)::after {
    background: var(--focus);
  }
</style>
