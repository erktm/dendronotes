<script lang="ts">
  // Where the open note leads: the notes its synapses point to, each next to
  // its first synapse in the text (components/Wires.svelte places the rows).
  import { app } from '../lib/state/app.svelte'
  import { flow, type Destination } from '../lib/state/flow.svelte'
  import { strings } from '../lib/strings'

  const t = strings.flow

  function open(d: Destination) {
    if (d.pending) return
    if (app.note) void app.openSynapse(d.target, d.markdown, app.note.path)
  }
</script>

<section aria-label={t.outLabel}>
  <h2 class="io">{t.leadsTo}</h2>
  <div class="rows out">
    {#each flow.outgoing as d (d.key)}
      <button
        type="button"
        class="r"
        class:missing={!d.resolved}
        class:pending={d.pending}
        data-wire-out={d.key}
        data-wire-kind={d.resolved ? (d.pending ? 'pending' : 'out') : 'missing'}
        title={d.resolved ?? t.createMissing(d.label)}
        onclick={() => open(d)}
      >
        <span class="r-name">{d.label}</span>
        {#if !d.resolved}<span class="r-sub">{t.missing}</span>{/if}
      </button>
    {:else}
      <p class="none">{t.noneOut}</p>
    {/each}
  </div>
</section>
