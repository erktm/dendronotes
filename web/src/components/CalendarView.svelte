<script lang="ts">
  // The calendar of due tasks: a day, a week or a month at a time. The tasks
  // come from the soma's shared list (tasksStore), are colored by how they
  // stand and are ticked right here; a click on one opens its note there.
  import Icon from './Icon.svelte'
  import { app } from '../lib/state/app.svelte'
  import { tasksStore } from '../lib/state/tasks.svelte'
  import type { Task } from '../lib/api/soma'
  import { type CalendarMode, dateOf, monthWeeks, rangeTitle, sameMonth, step, tasksByDay, weekDays } from '../lib/calendar'
  import { dueText, isMarked, matchesFilter, taskLabel, taskStatus } from '../lib/tasks'
  import { displayName } from '../lib/paths'
  import { strings } from '../lib/strings'

  const t = strings.calendar
  const KEY = 'dendronotes.calendar'
  /** Tasks a day of the month view lists before "+n more". */
  const MAX_CHIPS = 3

  function remembered(): { mode: CalendarMode; done: boolean } {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? '{}')
      return { mode: ['day', 'week', 'month'].includes(v.mode) ? v.mode : 'month', done: v.done === true }
    } catch {
      return { mode: 'month', done: false }
    }
  }

  const start = remembered()
  let mode = $state<CalendarMode>(start.mode)
  let showDone = $state(start.done)
  let filter = $state('')
  /** The day the view is about: shown alone, or within its week or month. */
  let day = $state(tasksStore.today)

  $effect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ mode, done: showDone }))
    } catch {
      // private mode: the choice is not kept
    }
  })

  const today = $derived(tasksStore.today)
  /** Marked tasks with a date: the calendar's tasks before filtering. */
  const dated = $derived((tasksStore.list ?? []).filter((task) => !!task.due && isMarked(task)))
  const shown = $derived(dated.filter((task) => (showDone || !task.done) && matchesFilter(task, filter.trim())))
  const byDay = $derived(tasksByDay(shown))
  const overdue = $derived(shown.filter((task) => !task.done && task.due! < today))
  const title = $derived(rangeTitle(day, mode))

  const weekdayShort = new Intl.DateTimeFormat('en', { weekday: 'short' })
  const longDay = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' })
  const dayNumber = (d: string) => Number(d.slice(8))
  const tasksOn = (d: string) => byDay.get(d) ?? []

  function openDay(d: string) {
    day = d
    mode = 'day'
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'Escape' && filter) {
      e.preventDefault()
      filter = ''
    }
  }
</script>

{#snippet row(task: Task, full: boolean)}
  {@const label = taskLabel(task.text) || '…'}
  {@const status = taskStatus(task, today)}
  <li class="row" class:done={task.done}>
    <input
      type="checkbox"
      checked={task.done}
      disabled={!app.can.write || tasksStore.busy === tasksStore.key(task)}
      aria-label={task.done ? strings.tasks.untick(label) : strings.tasks.tick(label)}
      onchange={(e) => {
        e.currentTarget.checked = task.done // the calendar follows the server
        void tasksStore.toggle(task)
      }}
    />
    <button type="button" class="text" title={strings.tasks.openNote(displayName(task.path))} onclick={() => void app.openAt(task.path, task.line)}>
      <span class="label"><span class="dot {status}" aria-hidden="true"></span>{label}</span>
      <span class="meta">
        {#if full && !task.done}<span class="due {status}">{dueText(task.due!, today)}</span>{/if}
        <span class="where">{displayName(task.path)}</span>
      </span>
    </button>
  </li>
{/snippet}

<div class="calendar">
  <header class="bar">
    <div class="nav">
      <button type="button" class="icon-btn" aria-label={t.previous[mode]} title={t.previous[mode]} onclick={() => (day = step(day, mode, -1))}>
        <Icon name="chevron-left" size={18} />
      </button>
      <button type="button" class="today-btn" onclick={() => (day = today)}>{t.today}</button>
      <button type="button" class="icon-btn" aria-label={t.next[mode]} title={t.next[mode]} onclick={() => (day = step(day, mode, 1))}>
        <Icon name="chevron" size={18} />
      </button>
      <h1 aria-live="polite">{title}</h1>
    </div>
    <div class="tools">
      <label class="field">
        <Icon name="task" size={15} />
        <span class="visually-hidden">{t.filter}</span>
        <input bind:value={filter} type="search" placeholder={t.placeholder} autocomplete="off" spellcheck="false" {onkeydown} />
      </label>
      <label class="check">
        <input type="checkbox" bind:checked={showDone} />
        <span>{t.showDone}</span>
      </label>
      <div class="segmented" role="group" aria-label={t.modeLabel}>
        {#each ['day', 'week', 'month'] as const as m (m)}
          <button type="button" aria-pressed={mode === m} onclick={() => (mode = m)}>{t.modes[m]}</button>
        {/each}
      </div>
    </div>
  </header>

  <div class="body">
    {#if tasksStore.list === null}
      <p class="hint">{strings.soma.loading}</p>
    {:else}
      {#if dated.length === 0}
        <p class="hint">{t.none}</p>
      {:else if shown.length === 0}
        <p class="hint">{t.noneShown}</p>
      {/if}
      {#if !tasksStore.complete}
        <p class="hint">{strings.tasks.incomplete}</p>
      {/if}

      {#if mode === 'month'}
        <div class="month">
          {#each weekDays(day) as d (d)}
            <div class="weekday" aria-hidden="true">{weekdayShort.format(dateOf(d))}</div>
          {/each}
          {#each monthWeeks(day) as week (week[0])}
            {#each week as d (d)}
              {@const list = tasksOn(d)}
              <div class="cell" class:out={!sameMonth(d, day)} class:today={d === today}>
                <button type="button" class="num" aria-label={t.showDay(longDay.format(dateOf(d)))} onclick={() => openDay(d)}>{dayNumber(d)}</button>
                <ul class="chips">
                  {#each list.slice(0, MAX_CHIPS) as task (tasksStore.key(task))}
                    {@const label = taskLabel(task.text) || '…'}
                    <li>
                      <button
                        type="button"
                        class="chip {taskStatus(task, today)}"
                        title={`${label} (${displayName(task.path)})`}
                        onclick={() => void app.openAt(task.path, task.line)}
                      >
                        <span class="dot {taskStatus(task, today)}" aria-hidden="true"></span>
                        <span class="chip-label">{label}</span>
                      </button>
                    </li>
                  {/each}
                </ul>
                {#if list.length > MAX_CHIPS}
                  <button type="button" class="more" onclick={() => openDay(d)}>{t.more(list.length - MAX_CHIPS)}</button>
                {/if}
              </div>
            {/each}
          {/each}
        </div>
      {:else if mode === 'week'}
        <div class="week">
          {#each weekDays(day) as d (d)}
            {@const list = tasksOn(d)}
            <section class="col" class:today={d === today}>
              <h2>
                <button type="button" aria-label={t.showDay(longDay.format(dateOf(d)))} onclick={() => openDay(d)}>
                  <span class="wd">{weekdayShort.format(dateOf(d))}</span>
                  <span class="num">{dayNumber(d)}</span>
                </button>
              </h2>
              {#if list.length}
                <ul class="rows">
                  {#each list as task (tasksStore.key(task))}{@render row(task, false)}{/each}
                </ul>
              {/if}
            </section>
          {/each}
        </div>
      {:else}
        <div class="day">
          {#if day === today && overdue.length}
            <section>
              <h2 class="overdue">{t.overdue} <span class="n">{overdue.length}</span></h2>
              <ul class="rows">
                {#each overdue as task (tasksStore.key(task))}{@render row(task, true)}{/each}
              </ul>
            </section>
          {/if}
          <section>
            <h2>{t.due} <span class="n">{tasksOn(day).length}</span></h2>
            {#if tasksOn(day).length}
              <ul class="rows">
                {#each tasksOn(day) as task (tasksStore.key(task))}{@render row(task, true)}{/each}
              </ul>
            {:else}
              <p class="hint">{t.nothing}</p>
            {/if}
          </section>
        </div>
      {/if}
    {/if}
  </div>
</div>

<style>
  .calendar {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    background: var(--bg);
  }
  .bar {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--space-4);
    padding: var(--space-3) var(--space-4);
    border-bottom: 1px solid var(--line);
  }
  .nav,
  .tools {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
  }
  h1 {
    margin: 0 0 0 var(--space-2);
    font-size: 1.15rem;
    font-weight: 650;
    white-space: nowrap;
  }
  .icon-btn,
  .today-btn {
    display: grid;
    place-items: center;
    height: 30px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--bg-raised);
    color: var(--text);
    font: inherit;
    font-size: var(--text-sm);
    cursor: pointer;
  }
  .icon-btn {
    width: 30px;
  }
  .today-btn {
    padding: 0 12px;
    font-weight: 550;
  }
  .icon-btn:hover,
  .today-btn:hover {
    background: var(--bg-hover);
  }
  .field {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 220px;
    max-width: 100%;
    height: 30px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--bg);
    color: var(--text-muted);
  }
  .field:focus-within {
    border-color: var(--accent);
    outline: 2px solid color-mix(in srgb, var(--accent) 25%, transparent);
  }
  .field input {
    flex: 1;
    min-width: 0;
    border: 0;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: var(--text-sm);
    outline: none;
  }
  .check {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--text-muted);
    font-size: var(--text-sm);
    cursor: pointer;
  }
  .check input {
    accent-color: var(--accent);
  }
  .segmented {
    display: inline-flex;
    padding: 2px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--bg-sunken);
  }
  .segmented button {
    height: 26px;
    padding: 0 12px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--text-muted);
    font: inherit;
    font-size: 12.5px;
    font-weight: 550;
    cursor: pointer;
  }
  .segmented button[aria-pressed='true'] {
    background: var(--bg-raised);
    color: var(--text);
    box-shadow: var(--shadow);
  }
  .body {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: var(--space-3) var(--space-4) var(--space-6);
  }
  .hint {
    margin: 0 0 var(--space-3);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /* Colors of how a task stands (taskStatus), from the tokens. */
  .dot {
    display: inline-block;
    flex: none;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--text-faint);
  }
  .dot.overdue {
    background: var(--err);
  }
  .dot.today {
    background: var(--accent);
  }
  .dot.soon {
    background: var(--warn-text);
  }
  .dot.later,
  .dot.none {
    background: var(--text-muted);
  }

  /* Month */
  .month {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    border-top: 1px solid var(--line);
    border-left: 1px solid var(--line);
  }
  .weekday {
    padding: 6px 8px;
    border-right: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
    background: var(--bg-sunken);
    color: var(--text-muted);
    font-size: var(--text-xs);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .cell {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
    min-height: 112px;
    padding: 4px;
    border-right: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
  }
  .cell.out {
    background: var(--bg-sunken);
  }
  .cell.out .num {
    color: var(--text-faint);
  }
  .num {
    align-self: flex-start;
    min-width: 24px;
    height: 24px;
    padding: 0 6px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--text-muted);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 600;
    cursor: pointer;
  }
  .num:hover {
    background: var(--bg-hover);
    color: var(--text);
  }
  .cell.today .num {
    background: var(--accent);
    color: var(--on-accent);
  }
  .chips {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .chip {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    min-width: 0;
    padding: 2px 6px;
    border: 0;
    border-radius: 5px;
    background: var(--bg-sunken);
    color: var(--text);
    font: inherit;
    font-size: 12px;
    text-align: left;
    cursor: pointer;
  }
  .chip:hover {
    filter: brightness(0.96);
    text-decoration: underline;
  }
  .chip.overdue {
    background: color-mix(in srgb, var(--err) 14%, transparent);
    color: var(--err);
  }
  .chip.today {
    background: var(--accent-soft);
    color: var(--accent);
  }
  .chip.soon {
    background: var(--warn-soft);
    color: var(--warn-text);
  }
  .chip.done {
    color: var(--text-faint);
    text-decoration: line-through;
  }
  .chip .dot {
    display: none;
  }
  .chip-label {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .more {
    align-self: flex-start;
    padding: 0 6px;
    border: 0;
    background: transparent;
    color: var(--text-muted);
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .more:hover {
    color: var(--text);
    text-decoration: underline;
  }

  /* Week */
  .week {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    min-height: 100%;
    border-left: 1px solid var(--line);
  }
  .col {
    min-width: 0;
    border-right: 1px solid var(--line);
  }
  .col h2 {
    position: sticky;
    top: 0;
    margin: 0;
    border-bottom: 1px solid var(--line);
    background: var(--bg);
  }
  .col h2 button {
    display: flex;
    align-items: baseline;
    gap: 6px;
    width: 100%;
    padding: 8px 10px;
    border: 0;
    background: transparent;
    color: var(--text-muted);
    font: inherit;
    cursor: pointer;
  }
  .col h2 button:hover {
    background: var(--bg-hover);
  }
  .col .wd {
    font-size: var(--text-xs);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .col .num {
    color: var(--text);
    font-size: 1.1rem;
    font-weight: 650;
  }
  .col.today h2 button,
  .col.today .num {
    color: var(--accent);
  }
  .col.today {
    background: color-mix(in srgb, var(--accent-soft) 45%, transparent);
  }
  .col .rows {
    padding: 6px;
  }
  .col .row {
    padding: 4px 2px;
  }

  /* Day */
  .day {
    max-width: 760px;
  }
  .day section + section {
    margin-top: var(--space-4);
  }
  .day h2 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 6px;
    color: var(--text-muted);
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .day h2.overdue {
    color: var(--err);
  }
  .n {
    color: var(--text-faint);
    font-weight: 500;
  }

  /* A task with its box, as in the task overview */
  .row {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 6px 4px;
    border-radius: var(--radius-sm);
  }
  .row:hover {
    background: var(--bg-hover);
  }
  .row input {
    flex: none;
    margin: 3px 0 0;
    accent-color: var(--accent);
  }
  .row .text {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: var(--text-sm);
    text-align: left;
    cursor: pointer;
  }
  .row .label {
    display: flex;
    align-items: baseline;
    gap: 7px;
    overflow-wrap: anywhere;
  }
  .row .label .dot {
    transform: translateY(-1px);
  }
  .row.done .label {
    color: var(--text-faint);
    text-decoration: line-through;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 10px;
    padding-left: 14px;
    color: var(--text-muted);
    font-size: var(--text-xs);
  }
  .due {
    font-weight: 600;
  }
  .due.overdue {
    color: var(--err);
  }
  .due.today {
    color: var(--accent);
  }
  .due.soon {
    color: var(--warn-text);
  }
  .where {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  /* Narrow screens: the month shows dots, the week becomes a list. */
  @media (max-width: 760px) {
    .bar {
      padding: var(--space-2) var(--space-3);
    }
    .body {
      padding: var(--space-2) var(--space-3) var(--space-6);
    }
    .field {
      width: 100%;
    }
    .tools {
      width: 100%;
    }
    .cell {
      min-height: 64px;
    }
    .chips {
      flex-direction: row;
      flex-wrap: wrap;
      gap: 3px;
      padding: 0 4px;
    }
    .chip {
      width: auto;
      padding: 0;
      background: transparent;
    }
    .chip-label {
      display: none;
    }
    .chip .dot {
      display: inline-block;
    }
    .dot {
      width: 8px;
      height: 8px;
    }
    .week {
      grid-template-columns: minmax(0, 1fr);
      border-left: 0;
    }
    .col {
      border-right: 0;
      border-bottom: 1px solid var(--line);
    }
  }
</style>
