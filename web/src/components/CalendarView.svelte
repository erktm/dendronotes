<script lang="ts">
  // The calendar of due tasks: a day, a week or a month at a time. The tasks
  // come from the soma's shared list (tasksStore); a click on one opens its
  // note there. The months stand on the left (Months), the tasks of the
  // chosen day on the right (DayTasks).
  import Icon from './Icon.svelte'
  import Options from './Options.svelte'
  import type { MenuItem } from './ContextMenu.svelte'
  import { focusOnMount } from '../lib/actions'
  import { app } from '../lib/state/app.svelte'
  import { tasksStore } from '../lib/state/tasks.svelte'
  import type { Task } from '../lib/api/soma'
  import { calendarView } from '../lib/state/calendarView.svelte'
  import { layout } from '../lib/state/layout.svelte'
  import { dateOf, monthWeeks, rangeTitle, sameMonth, step, weekDays } from '../lib/calendar'
  import { dueText, taskLabel, taskStatus } from '../lib/tasks'
  import { displayName } from '../lib/paths'
  import { strings } from '../lib/strings'

  const t = strings.calendar
  /** Tasks a day of the month view lists before "+n more". */
  const MAX_CHIPS = 3

  const view = calendarView
  let filtering = $state(view.filter !== '')

  $effect(() => view.remember())

  const today = $derived(tasksStore.today)
  const title = $derived(rangeTitle(view.day, view.mode))

  const weekdayShort = new Intl.DateTimeFormat('en', { weekday: 'short' })
  const longDay = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' })
  const dayNumber = (d: string) => Number(d.slice(8))
  const tasksOn = (d: string) => view.byDay.get(d) ?? []

  /** Chooses a day: its tasks stand on the right (a swipe away on phones). */
  function choose(d: string) {
    view.day = d
    if (tasksOn(d).length) layout.show('right')
  }

  const options = (): MenuItem[] => [
    ...(['day', 'week', 'month'] as const).map((m): MenuItem => ({ label: t.modes[m]!, icon: 'check', checked: view.mode === m, action: () => (view.mode = m) })),
    { label: t.showDone, icon: 'check', separator: true, checked: view.showDone, action: () => (view.showDone = !view.showDone) },
    { label: t.filter, icon: 'search', separator: true, action: () => (filtering = true) },
  ]

  function onkeydown(e: KeyboardEvent) {
    if (e.key !== 'Escape') return
    e.preventDefault()
    view.filter = ''
    filtering = false
  }
</script>

{#snippet row(task: Task, full: boolean)}
  {@const label = taskLabel(task.text) || '…'}
  {@const status = taskStatus(task, today)}
  <li class="row" class:done={task.done}>
    <input
      type="checkbox"
      class="tick"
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

<div class="page calendar" class:cols={view.mode === 'week'}>
  <header class="page-head">
    <h1 data-wire-title aria-live="polite">{title}</h1>
    <div class="page-tools">
      <button type="button" class="v-btn" aria-label={t.previous[view.mode]} title={t.previous[view.mode]} onclick={() => (view.day = step(view.day, view.mode, -1))}>
        <Icon name="chevron-left" size={17} />
      </button>
      <button type="button" class="v-btn" onclick={() => (view.day = today)}>{t.today}</button>
      <button type="button" class="v-btn" aria-label={t.next[view.mode]} title={t.next[view.mode]} onclick={() => (view.day = step(view.day, view.mode, 1))}>
        <Icon name="chevron" size={17} />
      </button>
      <Options label={t.modeLabel} items={options} />
    </div>
  </header>

  {#if filtering}
    <label class="v-filter">
      <Icon name="search" size={15} />
      <span class="visually-hidden">{t.filter}</span>
      <input bind:value={view.filter} type="search" placeholder={t.placeholder} autocomplete="off" spellcheck="false" {onkeydown} use:focusOnMount />
      <button type="button" class="v-btn" aria-label={strings.tasks.clear} title={strings.tasks.clear} onclick={() => ((view.filter = ''), (filtering = false))}><Icon name="close" size={15} /></button>
    </label>
  {/if}

  <div class="body">
    {#if tasksStore.list === null}
      <p class="hint">{strings.soma.loading}</p>
    {:else}
      {#if view.dated.length === 0}
        <p class="hint">{t.none}</p>
      {:else if view.shown.length === 0}
        <p class="hint">{t.noneShown}</p>
      {/if}
      {#if !tasksStore.complete}
        <p class="hint">{strings.tasks.incomplete}</p>
      {/if}

      {#if view.mode === 'month'}
        <div class="month">
          {#each weekDays(view.day) as d (d)}
            <div class="weekday" aria-hidden="true">{weekdayShort.format(dateOf(d))}</div>
          {/each}
          {#each monthWeeks(view.day) as week (week[0])}
            {#each week as d (d)}
              {@const list = tasksOn(d)}
              <div class="cell" class:out={!sameMonth(d, view.day)} class:today={d === today} class:chosen={d === view.day} data-wire-from={d === view.day ? 'day' : undefined}>
                <button type="button" class="num" aria-label={t.showDay(longDay.format(dateOf(d)))} onclick={() => choose(d)}>{dayNumber(d)}</button>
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
                  <button type="button" class="more" onclick={() => choose(d)}>{t.more(list.length - MAX_CHIPS)}</button>
                {/if}
              </div>
            {/each}
          {/each}
        </div>
      {:else if view.mode === 'week'}
        <div class="week">
          {#each weekDays(view.day) as d (d)}
            {@const list = tasksOn(d)}
            <section class="day-col" class:today={d === today} class:chosen={d === view.day}>
              <h2 data-wire-from={d === view.day ? 'day' : undefined}>
                <button type="button" aria-label={t.showDay(longDay.format(dateOf(d)))} onclick={() => choose(d)}>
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
          {#if view.day === today && view.overdue.length}
            <section>
              <h2 class="overdue">{t.overdue} <span class="n">{view.overdue.length}</span></h2>
              <ul class="rows">
                {#each view.overdue as task (tasksStore.key(task))}{@render row(task, true)}{/each}
              </ul>
            </section>
          {/if}
          <section>
            <h2>{t.due} <span class="n">{tasksOn(view.day).length}</span></h2>
            {#if tasksOn(view.day).length}
              <ul class="rows">
                {#each tasksOn(view.day) as task (tasksStore.key(task))}{@render row(task, true)}{/each}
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
    --page-measure: 760px;
  }
  .body {
    margin-top: 16px;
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
  }
  .weekday {
    padding: 4px 8px;
    color: var(--text-faint);
    font-size: 12.5px;
  }
  .cell {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
    min-height: 104px;
    padding: 6px 4px;
    border-top: 1px solid var(--line);
  }
  .cell.chosen {
    background: var(--bg-hover);
  }
  .cell.out .num {
    color: var(--text-faint);
    font-weight: 400;
  }
  .num {
    align-self: flex-start;
    min-width: 24px;
    height: 24px;
    padding: 0 4px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 13.5px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }
  /* The whole cell chooses the day; the tasks in it stay links. */
  .cell > .num::after {
    position: absolute;
    inset: 0;
    content: '';
  }
  .cell > .num:hover::after {
    box-shadow: inset 0 0 0 1px var(--line-strong);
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
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    min-width: 0;
    padding: 0 4px;
    border: 0;
    background: none;
    color: var(--text);
    font: inherit;
    font-size: 12.5px;
    line-height: 19px;
    text-align: left;
    cursor: pointer;
  }
  .chip:hover {
    text-decoration: underline;
  }
  .chip.overdue {
    color: var(--err);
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
    position: relative;
    z-index: 1;
    align-self: flex-start;
    padding: 0 6px;
    border: 0;
    background: transparent;
    color: var(--text-muted);
    font: inherit;
    font-size: 12px;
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
    gap: 0 10px;
  }
  .day-col {
    min-width: 0;
    border-top: 1px solid var(--line);
  }
  .day-col.chosen {
    border-top-color: var(--text);
  }
  .day-col h2 button {
    display: flex;
    align-items: baseline;
    gap: 6px;
    width: 100%;
    padding: 8px 0;
    border: 0;
    background: transparent;
    color: var(--text-faint);
    font: inherit;
    font-size: 12.5px;
    font-weight: 400;
    cursor: pointer;
  }
  .day-col .num {
    padding: 0;
    text-align: left;
    line-height: 24px;
  }
  .day-col.today h2 button,
  .day-col.today .num {
    color: var(--accent);
  }
  .day-col .row {
    gap: 6px;
    padding: 4px 0;
  }

  /* Day */
  .day section + section {
    margin-top: var(--space-4);
  }
  .day h2 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 6px;
    font-size: 16px;
    font-weight: 650;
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
    padding: 5px 0;
  }
  .row .tick {
    margin-top: 2px;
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

  /* Narrow screens: the month shows dots, the week becomes a list. */
  @media (max-width: 760px) {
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
    }
  }
</style>
