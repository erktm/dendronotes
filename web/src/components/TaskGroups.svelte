<script lang="ts">
  // The tasks by when they are due (or by note), to show one group alone.
  import { taskView } from '../lib/state/taskView.svelte'
  import { displayName } from '../lib/paths'
  import { strings } from '../lib/strings'

  const t = strings.tasks
</script>

<section aria-label={t.groupsLabel}>
  <h2 class="io">{t.groupsBy[taskView.grouping]}</h2>
  <div class="rows" data-wire-list>
    {#each [{ key: '', kind: 'all', tasks: null }, ...taskView.groups] as g (g.key)}
      {@const on = taskView.single ? taskView.only === g.key : g.key === ''}
      <button type="button" class="r" class:picked={on} class:late={g.kind === 'overdue'} data-wire-in={on ? '' : undefined} aria-pressed={on} onclick={() => (taskView.only = g.key)}>
        <span class="r-name" data-wire-end={on ? '' : undefined}>
          {g.kind === 'all' ? t.allOf[taskView.show] : g.kind === 'note' ? displayName(g.key) : t.groups[g.kind]}
          <span class="n">{g.tasks?.length ?? taskView.count}</span>
        </span>
      </button>
    {/each}
  </div>
</section>

<style>
  .n {
    margin-left: 6px;
    color: var(--text-faint);
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
    font-weight: 400;
  }
</style>
