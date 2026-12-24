<script lang="ts">
  // The note each task shown stands in, at the height of the task.
  import { app } from '../lib/state/app.svelte'
  import { tasksStore } from '../lib/state/tasks.svelte'
  import { taskView } from '../lib/state/taskView.svelte'
  import { displayName } from '../lib/paths'
  import { strings } from '../lib/strings'

  const rows = $derived(
    taskView.grouping === 'note'
      ? taskView.shown.map((g) => ({ key: g.key, path: g.key, line: 0 }))
      : taskView.shown.flatMap((g) => g.tasks).map((task) => ({ key: tasksStore.key(task), path: task.path, line: task.line })),
  )
</script>

<section aria-label={strings.tasks.sourcesLabel}>
  <h2 class="io">{strings.tasks.source}</h2>
  <div class="rows out">
    {#each rows as r (r.key)}
      <button type="button" class="r" data-wire-out={r.key} title={strings.tasks.openNote(displayName(r.path))} onclick={() => void app.openAt(r.path, r.line)}>
        <span class="r-name">{displayName(r.path)}</span>
      </button>
    {/each}
  </div>
</section>
