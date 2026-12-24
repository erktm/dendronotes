<script lang="ts">
  // What leads to the open note: the notes with a synapse to it.
  import { app } from '../lib/state/app.svelte'
  import { flow } from '../lib/state/flow.svelte'
  import { displayName } from '../lib/paths'
  import { strings } from '../lib/strings'

  const t = strings.flow
</script>

<section aria-label={t.inLabel}>
  <h2 class="io">{t.leadsHere}</h2>
  <div class="rows" data-wire-list>
    {#each flow.incoming ?? [] as s (s.path)}
      <button type="button" class="r" data-wire-in title={s.context || undefined} onclick={() => void app.navigate(s.path)}>
        <span class="r-name" data-wire-end>{displayName(s.path)}</span>
      </button>
    {:else}
      {#if flow.incoming}<p class="none">{t.noneIn}</p>{/if}
    {/each}
  </div>
</section>
