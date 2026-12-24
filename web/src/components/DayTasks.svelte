<script lang="ts">
  // The tasks due on the chosen day of the calendar, and its daily note.
  import { app } from '../lib/state/app.svelte'
  import { tasksStore } from '../lib/state/tasks.svelte'
  import { calendarView } from '../lib/state/calendarView.svelte'
  import { dateOf } from '../lib/calendar'
  import { dailyPath, dailyProblem } from '../lib/daily'
  import { displayName } from '../lib/paths'
  import { taskLabel, taskStatus } from '../lib/tasks'
  import { strings } from '../lib/strings'

  const dayName = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'long' })
  const day = $derived(dateOf(calendarView.day))
  const daily = $derived(dailyProblem(app.somaSettings, day) ? null : dailyPath(app.somaSettings, day))
  const written = $derived(daily !== null && app.notePaths.includes(daily))
  const tasks = $derived(calendarView.byDay.get(calendarView.day) ?? [])
</script>

<section aria-label={strings.calendar.due}>
  <header>
    <h2 class="io">{dayName.format(day)}</h2>
    {#if daily && (written || app.can.create)}
      <button type="button" class="daily" title={displayName(daily)} onclick={() => void app.openDaily(day)}>{written ? strings.daily.label : strings.daily.write}</button>
    {/if}
  </header>
  <div class="rows out">
    {#each tasks as task, i (tasksStore.key(task))}
      {@const label = taskLabel(task.text) || '…'}
      <div class="r task" class:late={taskStatus(task, tasksStore.today) === 'overdue'} class:done={task.done} data-wire-out={calendarView.mode === 'day' ? `none:${i}` : 'day'}>
        <input
          type="checkbox"
          class="tick"
          checked={task.done}
          disabled={!app.can.write || tasksStore.busy === tasksStore.key(task)}
          aria-label={task.done ? strings.tasks.untick(label) : strings.tasks.tick(label)}
          onchange={(e) => {
            e.currentTarget.checked = task.done // the list follows the server
            void tasksStore.toggle(task)
          }}
        />
        <button type="button" title={strings.tasks.openNote(displayName(task.path))} onclick={() => void app.openAt(task.path, task.line)}>
          <span class="r-name">{label}</span>
          <span class="r-sub">{displayName(task.path)}</span>
        </button>
      </div>
    {:else}
      <p class="none">{strings.calendar.nothingDue}</p>
    {/each}
  </div>
</section>

<style>
  header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
  }
  .daily {
    padding: 0 24px 0 0;
    color: var(--text-faint);
    font-size: 12.5px;
  }
  .daily:hover {
    color: var(--accent);
  }
  .task {
    flex-wrap: nowrap;
    align-items: flex-start;
    cursor: default;
  }
  .tick {
    margin-top: 3px;
  }
  button {
    display: grid;
    min-width: 0;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }
  .done .r-name {
    color: var(--text-faint);
    text-decoration: line-through;
  }
</style>
