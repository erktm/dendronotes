// The tasks of the open soma, shared by the task overview, the calendar and
// the counter in the sidebar. The shell loads them when the soma changes and
// again after change events; ticking goes through here so every view follows.

import * as api from '../api/soma'
import type { Task } from '../api/soma'
import { ApiError } from '../api/client'
import { errorMessage } from '../errors'
import { strings } from '../strings'
import { isMarked, localDay } from '../tasks'
import { app } from './app.svelte'

class Tasks {
  /** null until the first list of this soma has arrived. */
  list = $state.raw<Task[] | null>(null)
  /** false when the server left tasks out (more than it lists). */
  complete = $state(true)
  /** The local day the statuses are worked out for. */
  today = $state(localDay())
  /** The task being ticked (its key), so its box waits. */
  busy = $state<string | null>(null)
  /** Marked open tasks whose date has passed. */
  overdue = $derived(this.list ? this.list.filter((t) => !t.done && !!t.due && t.due < this.today && isMarked(t)).length : 0)

  private soma = ''
  private ctrl: AbortController | null = null

  /** Loads the tasks of a soma; a list of another soma is dropped at once. */
  async load(soma: string): Promise<void> {
    if (soma !== this.soma) {
      this.soma = soma
      this.list = null
      this.complete = true
    }
    this.ctrl?.abort()
    const ctrl = (this.ctrl = new AbortController())
    try {
      const r = await api.tasks(ctrl.signal)
      if (ctrl.signal.aborted || soma !== this.soma) return
      this.list = r.tasks
      this.complete = r.complete
      this.refreshToday()
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      if (!(err instanceof ApiError && err.status === 401)) app.toast(errorMessage(err))
    }
  }

  /** Whether the list shown is the one of this soma. */
  isFor(soma: string): boolean {
    return this.soma === soma && this.list !== null
  }

  /** Forgets the list (signed out, no soma). */
  reset(): void {
    this.ctrl?.abort()
    this.soma = ''
    this.list = null
    this.complete = true
  }

  /** Moves on to the new day after midnight or when the tab comes back. */
  refreshToday(): void {
    const day = localDay()
    if (day !== this.today) this.today = day
  }

  /** The key of a task within the soma. */
  key(task: Task): string {
    return `${task.path}:${task.line}`
  }

  /**
   * Ticks or unticks a task. A task that changed in the meantime is left
   * alone and the list is loaded again.
   */
  async toggle(task: Task): Promise<void> {
    if (!app.may('write') || this.busy) return
    this.busy = this.key(task)
    try {
      const r = await api.toggleTask(task.path, task.line, task.raw)
      this.list = (this.list ?? []).map((x) => (x === task ? { ...x, done: r.done, raw: r.raw } : x))
    } catch (err) {
      if (err instanceof ApiError && err.code === 'task_changed') {
        app.toast(strings.tasks.changed, 'info')
        await this.load(this.soma)
      } else app.toast(errorMessage(err))
    }
    this.busy = null
  }
}

export const tasksStore = new Tasks()
