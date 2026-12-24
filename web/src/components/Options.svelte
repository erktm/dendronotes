<script lang="ts">
  // One quiet button for how a view shows its content; the choices are in
  // its menu, so the view itself stays free of controls.
  import ContextMenu, { type MenuItem } from './ContextMenu.svelte'
  import Icon from './Icon.svelte'

  let { label, items }: { label: string; items: () => MenuItem[] } = $props()

  let menu = $state<{ x: number; y: number; items: MenuItem[] } | null>(null)
  function open(e: MouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    menu = { x: r.right - 220, y: r.bottom + 6, items: items() }
  }
</script>

<button type="button" class="v-btn" aria-haspopup="menu" aria-expanded={menu !== null} aria-label={label} title={label} onclick={open}>
  <Icon name="sort" size={17} />
</button>
{#if menu}
  <ContextMenu x={menu.x} y={menu.y} items={menu.items} onclose={() => (menu = null)} />
{/if}
