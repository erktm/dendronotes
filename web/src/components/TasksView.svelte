<script lang="ts">
  // The task overview: every "- [ ]" of the soma's notes, grouped by when it
  // is due or by note, ticked right here (the server writes the note, open
  // ones take the change up like any change made elsewhere). The groups stand
  // on the left (TaskGroups), the tasks' notes on the right (TaskSources).
  import Icon from './Icon.svelte'
  import Options from './Options.svelte'
  import type { MenuItem } from './ContextMenu.svelte'
  import { focusOnMount } from '../lib/actions'
  import { app } from '../lib/state/app.svelte'
  import { tasksStore } from '../lib/state/tasks.svelte'
  import { taskView } from '../lib/state/taskView.svelte'
  import * as api from '../lib/api/soma'
  import { errorMessage } from '../lib/errors'
  import { dirname, displayName, isNote } from '../lib/paths'
  import { addDays, dueText, taskLabel, taskStatus } from '../lib/tasks'
  import { strings } from '../lib/strings'

  const t = strings.tasks
  const TASKS_NOTE = 'Tasks.md'

  let newText = $state('')
  let newDue = $state('')
  let adding = $state(false)
  let filtering = $state(taskView.filter !== '')
  /** The note opened last, when it is still there (and a Markdown note). */
  const openNote = $derived(app.lastNotePath && isNote(app.lastNotePath) && app.notePaths.includes(app.lastNotePath) ? app.lastNotePath : null)
  const targetPath = $derived(taskView.target === 'open' && openNote ? openNote : TASKS_NOTE)
  const tasks = $derived(tasksStore.list)
  const today = $derived(tasksStore.today)

  $effect(() => taskView.remember())

  const options = (): MenuItem[] => [
    ...(['open', 'done', 'all'] as const).map((s): MenuItem => ({ label: t.showNames[s]!, icon: 'check', checked: taskView.show === s, action: () => (taskView.show = s) })),
    ...(['date', 'note'] as const).map((g, i): MenuItem => ({ label: t.grouping[g]!, icon: 'check', separator: i === 0, checked: taskView.grouping === g, action: () => (taskView.grouping = g) })),
    { label: t.everyCheckbox, icon: 'check', separator: true, checked: taskView.every, action: () => (taskView.every = !taskView.every) },
    { label: t.filter, icon: 'search', separator: true, action: () => (filtering = true) },
  ]

  /** Adds a task, marked so that it shows here: by its date, or with #task. */
  async function addTask(e: SubmitEvent) {
    e.preventDefault()
    const text = newText.trim()
    if (!text || adding || !app.may('write')) return
    adding = true
    const path = targetPath
    try {
      await api.addTask(path, newDue ? text : `${text} #task`, newDue || undefined)
      newText = ''
      newDue = ''
      app.toast(t.added(displayName(path)), 'info')
      await tasksStore.load(app.somaId)
    } catch (err) {
      app.toast(errorMessage(err))
    }
    adding = false
  }

  const dayFormat = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' })
  const yearFormat = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' })
  function dueLabel(due: string): string {
    if (due === today) return t.today
    if (due === addDays(today, 1)) return t.tomorrow
    if (due === addDays(today, -1)) return t.yesterday
    const [y, m, d] = due.split('-').map(Number)
    const date = new Date(y!, m! - 1, d!)
    return (due.slice(0, 4) === today.slice(0, 4) ? dayFormat : yearFormat).format(date)
  }

  function onfilterkey(e: KeyboardEvent) {
    if (e.key !== 'Escape') return
    e.preventDefault()
    taskView.filter = ''
    filtering = false
  }
</script>

<div class="page tasks">
  <header class="page-head">
    <h1 data-wire-title>{t.title}</h1>
    <div class="page-tools"><Options label={t.options} items={options} /></div>
  </header>

  {#if filtering}
    <label class="v-filter">
      <Icon name="search" size={15} />
      <span class="visually-hidden">{t.filter}</span>
      <input bind:value={taskView.filter} type="search" placeholder={t.placeholder} autocomplete="off" spellcheck="false" onkeydown={onfilterkey} use:focusOnMount />
      <button type="button" class="v-btn" aria-label={t.clear} title={t.clear} onclick={() => ((taskView.filter = ''), (filtering = false))}><Icon name="close" size={15} /></button>
    </label>
  {/if}

  {#if app.can.write}
    <form class="add" onsubmit={addTask}>
      <Icon name="plus" size={15} />
      <label class="visually-hidden" for="new-task">{t.newTask}</label>
      <input id="new-task" bind:value={newText} placeholder={t.newTaskPlaceholder} autocomplete="off" maxlength="2000" />
      {#if newText}
        <label class="visually-hidden" for="new-due">{t.dueDate}</label>
        <input id="new-due" type="date" bind:value={newDue} title={t.dueDate} />
        <label class="visually-hidden" for="new-target">{t.addTo}</label>
        <select id="new-target" bind:value={taskView.target} title={t.addTo}>
          <option value="tasks">{t.tasksNote}</option>
          {#if openNote}
            <option value="open">{displayName(openNote)}</option>
          {/if}
        </select>
        <button type="submit" disabled={!newText.trim() || adding}>{t.add}</button>
      {/if}
    </form>
  {/if}

  {#if tasks === null}
    <p class="hint">{strings.soma.loading}</p>
  {:else if tasks.length === 0 || taskView.hidden}
    <p class="hint">{t.empty}</p>
  {:else if taskView.groups.length === 0}
    <p class="hint">{taskView.filter.trim() ? t.emptyFilter : t.emptyShown}</p>
  {:else}
    {#each taskView.shown as g (g.key)}
      <section>
        {#if g.kind === 'note'}
          <h2 data-wire-from={g.key}>
            <button type="button" class="note-link" onclick={() => void app.openAt(g.key, 0)}>{displayName(g.key)}</button>
            {#if dirname(g.key)}<span class="folder">{dirname(g.key)}</span>{/if}
          </h2>
        {:else}
          <h2 class:overdue={g.kind === 'overdue'}>{t.groups[g.kind]}</h2>
        {/if}
        <ul>
          {#each g.tasks as task (tasksStore.key(task))}
            {@const label = taskLabel(task.text) || '…'}
            <li class:done={task.done} data-wire-from={taskView.grouping === 'date' ? tasksStore.key(task) : undefined}>
              <input
                type="checkbox"
                class="tick"
                checked={task.done}
                disabled={!app.can.write || tasksStore.busy === tasksStore.key(task)}
                aria-label={task.done ? t.untick(label) : t.tick(label)}
                onchange={(e) => {
                  e.currentTarget.checked = task.done // the list follows the server
                  void tasksStore.toggle(task)
                }}
              />
              <button type="button" class="text" title={t.openNote(displayName(task.path))} onclick={() => void app.openAt(task.path, task.line)}>{label}</button>
              {#if task.due}
                <span class="due {taskStatus(task, today)}" title={task.done ? undefined : dueText(task.due, today)}>{dueLabel(task.due)}</span>
              {/if}
            </li>
          {/each}
        </ul>
      </section>
    {/each}
    {#if !tasksStore.complete}
      <p class="hint">{t.incomplete}</p>
    {/if}
  {/if}
</div>

<style>
  .add {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
    min-height: 36px;
    margin-top: 12px;
    color: var(--text-faint);
  }
  .add input,
  .add select {
    min-width: 0;
    height: 30px;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 15px;
  }
  .add #new-task {
    flex: 1;
    min-width: 160px;
  }
  .add #new-task:focus {
    outline: none;
  }
  .add:focus-within {
    box-shadow: 0 1px 0 var(--accent);
  }
  .add #new-due,
  .add select {
    max-width: 170px;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
  .add button {
    height: 28px;
    padding: 0 14px;
    border: 0;
    border-radius: 999px;
    background: var(--accent);
    color: var(--on-accent);
    font-size: var(--text-sm);
    font-weight: 600;
    cursor: pointer;
  }
  .add button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .hint {
    margin-top: 20px;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
  h2 {
    display: flex;
    align-items: baseline;
    gap: 10px;
    margin: 24px 0 4px;
    font-size: 16px;
    font-weight: 650;
    line-height: 26px;
  }
  h2.overdue {
    color: var(--err);
  }
  .note-link {
    overflow: hidden;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    white-space: nowrap;
    text-overflow: ellipsis;
    cursor: pointer;
  }
  .note-link:hover {
    color: var(--accent);
  }
  .folder {
    overflow: hidden;
    color: var(--text-faint);
    font-size: 12.5px;
    font-weight: 400;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: flex-start;
    gap: 11px;
    padding: 4px 0;
    font-size: 15px;
    line-height: 26px;
  }
  .tick {
    margin-top: 5px;
  }
  .text {
    flex: 1;
    min-width: 0;
    padding: 0;
    border: 0;
    background: none;
    color: var(--text);
    line-height: inherit;
    text-align: left;
    overflow-wrap: anywhere;
    cursor: pointer;
  }
  .text:hover {
    color: var(--accent);
  }
  li.done .text {
    color: var(--text-faint);
    text-decoration: line-through;
  }
  .due {
    flex: none;
    color: var(--text-faint);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  .due.overdue {
    color: var(--err);
  }
  .due.today {
    color: var(--accent);
  }
</style>
