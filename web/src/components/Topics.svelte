<script lang="ts">
  // The topics of the tutorials.
  import { router } from '../lib/router.svelte'
  import { strings } from '../lib/strings'

  const t = strings.tutorials
  const open = $derived(t.topics.find((x) => x.id === router.topic) ?? t.topics[0]!)
</script>

<nav aria-label={t.topicsLabel}>
  <h2 class="io">{t.topicsShort}</h2>
  <div class="rows" data-wire-list>
    {#each t.topics as x (x.id)}
      <button type="button" class="r" class:picked={x.id === open.id} data-wire-in={x.id === open.id ? '' : undefined} aria-current={x.id === open.id ? 'page' : undefined} title={x.summary} onclick={() => router.goTutorials(x.id)}>
        <span class="r-name" data-wire-end={x.id === open.id ? '' : undefined}>{x.title}</span>
      </button>
    {/each}
  </div>
</nav>
