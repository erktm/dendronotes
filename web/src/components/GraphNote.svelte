<script lang="ts">
  // The note chosen in the graph: what leads there and where it leads.
  import { app } from '../lib/state/app.svelte'
  import { graphView } from '../lib/state/graphView.svelte'
  import type { GraphNode } from '../lib/api/soma'
  import { drawingTitle, isDrawingPath } from '../lib/drawing/paths'
  import { displayName } from '../lib/paths'
  import { strings } from '../lib/strings'

  const t = strings.graph
  const name = (n: GraphNode) => (n.missing ? (n.label ?? n.id.slice(1)) : isDrawingPath(n.id) ? drawingTitle(n.id) : displayName(n.id))
  const node = $derived(graphView.node)
</script>

{#snippet list(label: string, nodes: GraphNode[], none: string)}
  <h2 class="io">{label}</h2>
  {#each nodes as n (n.id)}
    <button type="button" class="r" class:missing={n.missing} onclick={() => (graphView.picked = n.id)}>
      <span class="r-name">{name(n)}</span>
    </button>
  {:else}
    <p class="none within">{none}</p>
  {/each}
{/snippet}

<section aria-label={t.noteLabel}>
  {#if node}
    <h2 class="io">{t.chosen}</h2>
    <p class="name">{name(node)}</p>
    {#if !node.missing}
      <button type="button" class="open" onclick={() => void app.navigate(node.id)}>{t.openNote}</button>
    {/if}
    {@render list(strings.flow.leadsHere, graphView.leadsHere, strings.flow.noneIn)}
    {@render list(strings.flow.leadsTo, graphView.leadsTo, strings.flow.noneOut)}
  {:else}
    <h2 class="io">{t.chosen}</h2>
    <p class="none">{t.pick}</p>
  {/if}
</section>

<style>
  .name {
    margin: 0;
    padding: 4px 24px 6px;
    font-size: 17px;
    font-weight: 650;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }
  .open {
    margin: 0 24px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    font-size: 14px;
    cursor: pointer;
  }
  .open:hover {
    text-decoration: underline;
  }
  /* Under the label, where the ends of lines are in the other views. */
  :global(.wired) .name {
    padding-left: 54px;
  }
  :global(.wired) .open {
    margin-left: 54px;
  }
  :global(.wired) .r {
    width: auto;
    max-width: calc(100% - 56px);
    margin-right: 12px;
    margin-left: 44px;
  }
</style>
