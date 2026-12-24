<script lang="ts">
  // The folders of the soma, to see where in the graph their notes lie.
  import { graphView } from '../lib/state/graphView.svelte'
  import { strings } from '../lib/strings'

  const t = strings.graph
</script>

<section aria-label={t.foldersLabel}>
  <h2 class="io">{t.folders}</h2>
  <div class="rows">
    {#each [null, ...graphView.folders] as f (f?.[0] ?? ' all')}
      {@const on = graphView.folder === (f?.[0] ?? null)}
      <button type="button" class="r" class:picked={on} aria-pressed={on} onclick={() => (graphView.folder = f?.[0] ?? null)}>
        <span class="r-name">{f ? f[0] || t.topLevel : t.all}</span>
        <span class="r-note">{f ? f[1] : graphView.notes.length}</span>
      </button>
    {/each}
  </div>
</section>
