<script lang="ts">
  // The task overview: every "- [ ]" of the soma's notes, filtered and grouped
  // by when it is due or by note, ticked right here (the server writes the
  // note, open ones take the change up like any change made elsewhere).
  import Icon from './Icon.svelte'
  import { app } from '../lib/state/app.svelte'
  import { live } from '../lib/state/live.svelte'
  import * as api from '../lib/api/soma'
  import type { Task } from '../lib/api/soma'
  import { ApiError } from '../lib/api/client'
  import { errorMessage } from '../lib/errors'
  import { dirname, displayName, isNote } from '../lib/paths'
  import { type TaskGrouping, type TaskShow, addDays, dueKind, groupTasks, localDay, taskLabel } from '../lib/tasks'
  import { strings } from '../lib/strings'

  const t = strings.tasks
  const KEY = 'dendronotes.tasks'

  type Target = 'tasks' | 'open'
  function remembered(): { show: TaskShow; grouping: TaskGrouping; every: boolean; target: Target } {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? '{}')
      return {
        show: ['open', 'done', 'all'].includes(v.show) ? v.show : 'open',
        grouping: v.grouping === 'note' ? 'note' : 'date',
        every: v.every === true,
        target: v.target === 'open' ? 'open' : 'tasks',
      }
    } catch {
      return { show: 'open', grouping: 'date', every: false, target: 'tasks' }
    }
  }

  const start = remembered()
  let show = $state<TaskShow>(start.show)
  let grouping = $state<TaskGrouping>(start.grouping)
  /** Also checkboxes without #task or a due date. */
  let everyCheckbox = $state(start.every)
  /** Where a new task goes: a note of its own, or the open note. */
  let target = $state<Target>(start.target)
  let newText = $state('')
  let newDue = $state('')
  let adding = $state(false)
  const TASKS_NOTE = 'Tasks.md'
  /** The open note, when one is open (and a Markdown note). */
  const openNote = $derived(app.note && isNote(app.note.path) ? app.note.path : null)
  const targetPath = $derived(target === 'open' && openNote ? openNote : TASKS_NOTE)
  let filter = $state('')
  let tasks = $state.raw<Task[] | null>(null)
  let complete = $state(true)
  let today = $state(localDay())
  let busy = $state<string | null>(null)

  $effect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ show, grouping, every: everyCheckbox, target }))
    } catch {
      // private mode: the choice is not kept
    }
  })

  // Load the tasks, and again whenever the soma changes.
  $effect(() => {
    void live.version
    void app.somaId
    const ctrl = new AbortController()
    api.tasks(ctrl.signal).then(
      (r) => {
        tasks = r.tasks
        complete = r.complete
        today = localDay()
      },
      (err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        if (!(err instanceof ApiError && err.status === 401)) app.toast(errorMessage(err))
      },
    )
    return () => ctrl.abort()
  })

  const groups = $derived(tasks ? groupTasks(tasks, show, grouping, filter.trim(), today, everyCheckbox) : [])
  /** Some checkboxes are left out because they are not marked as tasks. */
  const hidden = $derived(!everyCheckbox && !!tasks && tasks.length > 0 && groupTasks(tasks, 'all', 'note', '', today).length === 0)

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
      const r = await api.tasks().catch(() => null)
      if (r) tasks = r.tasks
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

  const keyOf = (task: Task) => `${task.path}:${task.line}`

  async function toggle(task: Task) {
    if (!app.may('write') || busy) return
    busy = keyOf(task)
    try {
      const r = await api.toggleTask(task.path, task.line, task.raw)
      tasks = (tasks ?? []).map((x) => (x === task ? { ...x, done: r.done, raw: r.raw } : x))
    } catch (err) {
      if (err instanceof ApiError && err.code === 'task_changed') {
        app.toast(t.changed, 'info')
        const r = await api.tasks().catch(() => null)
        if (r) tasks = r.tasks
      } else app.toast(errorMessage(err))
    }
    busy = null
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault()
      if (filter) filter = ''
      else app.sidebarView = 'files'
    }
  }
</script>

<div class="tasks">
  <header class="head">
    <label class="field">
      <Icon name="task" size={16} />
      <span class="visually-hidden">{t.filter}</span>
      <input bind:value={filter} type="search" placeholder={t.placeholder} autocomplete="off" spellcheck="false" {onkeydown} />
    </label>
    {#if filter}
      <button type="button" class="clear" aria-label={t.clear} title={t.clear} onclick={() => (filter = '')}>
        <Icon name="close" size={16} />
      </button>
    {/if}
  </header>

  {#if app.can.write}
    <form class="add" onsubmit={addTask}>
      <label class="visually-hidden" for="new-task">{t.newTask}</label>
      <input id="new-task" class="new-text" bind:value={newText} placeholder={t.newTaskPlaceholder} autocomplete="off" maxlength="2000" />
      <div class="add-row">
        <label class="visually-hidden" for="new-due">{t.dueDate}</label>
        <input id="new-due" class="new-due" type="date" bind:value={newDue} title={t.dueDate} />
        <button type="submit" class="add-btn" disabled={!newText.trim() || adding}>{t.add}</button>
      </div>
      <label class="add-to">
        <span>{t.addTo}</span>
        <select bind:value={target}>
          <option value="tasks">{t.tasksNote}</option>
          {#if openNote}
            <option value="open">{t.openNoteTarget(displayName(openNote))}</option>
          {/if}
        </select>
      </label>
    </form>
  {/if}

  <div class="bar">
    <div class="segmented" role="group" aria-label={t.showLabel}>
      {#each ['open', 'done', 'all'] as const as s (s)}
        <button type="button" aria-pressed={show === s} onclick={() => (show = s)}>{t.show[s]}</button>
      {/each}
    </div>
    <div class="segmented" role="group" aria-label={t.groupingLabel}>
      {#each ['date', 'note'] as const as g (g)}
        <button type="button" aria-pressed={grouping === g} onclick={() => (grouping = g)}>{t.grouping[g]}</button>
      {/each}
    </div>
    <label class="every" title={t.everyCheckboxHint}>
      <input type="checkbox" bind:checked={everyCheckbox} />
      <span>{t.everyCheckbox}</span>
    </label>
  </div>

  <div class="body">
    {#if tasks === null}
      <p class="hint">{strings.soma.loading}</p>
    {:else if tasks.length === 0 || hidden}
      <p class="hint">{t.empty}</p>
    {:else if groups.length === 0}
      <p class="hint">{filter.trim() ? t.emptyFilter : t.emptyShown}</p>
    {:else}
      <p class="hint">{t.about}</p>
      {#if !complete}
        <p class="hint">{t.incomplete}</p>
      {/if}
      {#each groups as g (g.key)}
        <section>
          <h2 class:overdue={g.kind === 'overdue'}>
            {#if g.kind === 'note'}
              <button type="button" class="note-link" onclick={() => void app.openAt(g.key, 0)}>{displayName(g.key)}</button>
              {#if dirname(g.key)}<span class="folder">{dirname(g.key)}</span>{/if}
            {:else}
              {t.groups[g.kind]}
            {/if}
            <span class="n">{g.tasks.length}</span>
          </h2>
          <ul>
            {#each g.tasks as task (keyOf(task))}
              <li class:done={task.done}>
                <input
                  type="checkbox"
                  checked={task.done}
                  disabled={!app.can.write || busy === keyOf(task)}
                  aria-label={task.done ? t.untick(taskLabel(task.text)) : t.tick(taskLabel(task.text))}
                  onchange={(e) => {
                    e.currentTarget.checked = task.done // the list follows the server
                    void toggle(task)
                  }}
                />
                <button type="button" class="text" title={t.openNote(displayName(task.path))} onclick={() => void app.openAt(task.path, task.line)}>
                  <span class="label">{taskLabel(task.text) || '…'}</span>
                  <span class="meta">
                    {#if task.due}
                      <span class="due {task.done ? '' : dueKind(task.due, today)}">{dueLabel(task.due)}</span>
                    {/if}
                    {#if grouping === 'date'}
                      <span class="where">{displayName(task.path)}</span>
                    {/if}
                  </span>
                </button>
              </li>
            {/each}
          </ul>
        </section>
      {/each}
    {/if}
  </div>
</div>

<style>
  .tasks {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }
  .head {
    display: flex;
    flex: none;
    align-items: center;
    gap: 4px;
    height: 48px;
    padding: 0 var(--space-2) 0 var(--space-3);
    border-bottom: 1px solid var(--line);
  }
  .field {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 8px;
    min-width: 0;
    height: 32px;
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
  .field input::-webkit-search-cancel-button {
    display: none;
  }
  .clear {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
  }
  .clear:hover {
    background: var(--bg-hover);
    color: var(--text);
  }
  .add {
    display: flex;
    flex: none;
    flex-direction: column;
    gap: 6px;
    padding: var(--space-3);
    border-bottom: 1px solid var(--line);
  }
  .add input,
  .add select {
    min-width: 0;
    height: 30px;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--bg);
    color: var(--text);
    font: inherit;
    font-size: var(--text-sm);
  }
  .add input:focus,
  .add select:focus {
    border-color: var(--accent);
    outline: 2px solid color-mix(in srgb, var(--accent) 25%, transparent);
  }
  .add-row {
    display: flex;
    gap: 6px;
  }
  .new-due {
    flex: 1;
    color-scheme: light dark;
  }
  .add-btn {
    flex: none;
    height: 30px;
    padding: 0 14px;
    border: 0;
    border-radius: 8px;
    background: var(--accent);
    color: var(--on-accent);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 600;
    cursor: pointer;
  }
  .add-btn:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .add-to {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--text-faint);
    font-size: var(--text-xs);
  }
  .add-to select {
    flex: 1;
    height: 26px;
    font-size: var(--text-xs);
  }
  .every {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--text-muted);
    font-size: var(--text-xs);
    cursor: pointer;
  }
  .every input {
    accent-color: var(--accent);
  }
  .bar {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    gap: 6px;
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--line);
  }
  .segmented {
    display: inline-flex;
    padding: 2px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--bg-sunken);
  }
  .segmented button {
    height: 24px;
    padding: 0 8px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--text-muted);
    font: inherit;
    font-size: var(--text-xs);
    cursor: pointer;
  }
  .segmented button[aria-pressed='true'] {
    background: var(--bg-raised);
    color: var(--text);
    font-weight: 600;
  }
  .body {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: var(--space-2) var(--space-2) var(--space-4);
  }
  .hint {
    margin: 6px;
    color: var(--text-faint);
    font-size: var(--text-xs);
    line-height: 1.5;
  }
  h2 {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin: 14px 6px 4px;
    color: var(--text-muted);
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.06em;
  }
  h2.overdue {
    color: var(--err);
  }
  .note-link {
    overflow: hidden;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: var(--text-sm);
    letter-spacing: 0;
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
    font-weight: 400;
    letter-spacing: 0;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .n {
    margin-left: auto;
    color: var(--text-faint);
    font-weight: 400;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 4px 6px;
    border-radius: 8px;
  }
  li:hover {
    background: var(--bg-hover);
  }
  li input {
    flex: none;
    width: 15px;
    height: 15px;
    margin: 3px 0 0;
    accent-color: var(--accent);
    cursor: pointer;
  }
  li input:disabled {
    cursor: default;
  }
  .text {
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
    text-align: left;
    cursor: pointer;
  }
  .label {
    font-size: var(--text-sm);
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
  li.done .label {
    color: var(--text-faint);
    text-decoration: line-through;
  }
  .meta {
    display: flex;
    gap: 8px;
    min-width: 0;
    color: var(--text-faint);
    font-size: var(--text-xs);
  }
  .meta:empty {
    display: none;
  }
  .due {
    flex: none;
    font-weight: 600;
  }
  .due.overdue {
    color: var(--err);
  }
  .due.today {
    color: var(--accent);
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
</style>
