<script lang="ts">
  // Phones show one column at a time. This switch at the bottom names them
  // and says which one is open.
  import { layout, type Page } from '../lib/state/layout.svelte'
  import { strings } from '../lib/strings'

  let { pages }: { pages: { page: Page; name: string }[] } = $props()
</script>

<nav class="capsule" aria-label={strings.flow.pages}>
  {#each pages as p (p.page)}
    <button type="button" aria-current={layout.page === p.page ? 'page' : undefined} onclick={() => layout.show(p.page)}>{p.name}</button>
  {/each}
</nav>

<style>
  .capsule {
    position: absolute;
    z-index: 20;
    bottom: max(14px, env(safe-area-inset-bottom));
    left: 50%;
    display: flex;
    max-width: calc(100% - 24px);
    padding: 3px;
    border: 1px solid var(--line);
    border-radius: var(--pill);
    background: color-mix(in srgb, var(--bg-raised) 88%, transparent);
    box-shadow: var(--shadow);
    backdrop-filter: blur(18px) saturate(1.6);
    transform: translateX(-50%);
  }
  button {
    overflow: hidden;
    min-width: 0;
    height: 38px;
    padding: 0 14px;
    border: 0;
    border-radius: var(--pill);
    background: none;
    color: var(--text-muted);
    font-size: 14px;
    white-space: nowrap;
    text-overflow: ellipsis;
    cursor: pointer;
  }
  button[aria-current='page'] {
    background: var(--pick);
    color: var(--on-pick);
  }
</style>
