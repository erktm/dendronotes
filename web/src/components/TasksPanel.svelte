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
  import { dirname, displayName } from '../lib/paths'
  import { type TaskGrouping, type TaskShow, addDays, dueKind, groupTasks, localDay, taskLabel } from '../lib/tasks'
  import { strings } from '../lib/strings'

  const t = strings.tasks
  const KEY = 'dendronotes.tasks'

  function remembered(): { show: TaskShow; grouping: TaskGrouping } {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? '{}')
      return { show: ['open', 'done', 'all'].includes(v.show) ? v.show : 'open', grouping: v.grouping === 'note' ? 'note' : 'date' }
    } catch {
      return { show: 'open', grouping: 'date' }
    }
  }

  let show = $state<TaskShow>(remembered().show)
  let grouping = $state<TaskGrouping>(remembered().grouping)
  let filter = $state('')
  let tasks = $state.raw<Task[] | null>(null)
  let complete = $state(true)
  let today = $state(localDay())
  let busy = $state<string | null>(null)

  $effect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ show, grouping }))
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

  const groups = $derived(tasks ? groupTasks(tasks, show, grouping, filter.trim(), today) : [])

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
  </div>

  <div class="body">
    {#if tasks === null}
      <p class="hint">{strings.soma.loading}</p>
    {:else if tasks.length === 0}
      <p class="hint">{t.empty}</p>
    {:else if groups.length === 0}
      <p class="hint">{filter.trim() ? t.emptyFilter : t.emptyShown}</p>
    {:else}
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
