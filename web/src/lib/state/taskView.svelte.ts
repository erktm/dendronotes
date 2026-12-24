// What the task overview shows, shared by its three columns: the groups on
// the left, the tasks in the middle and their notes on the right. The choices
// are kept in the browser.

import { groupTasks, type TaskGrouping, type TaskShow } from '../tasks'
import { tasksStore } from './tasks.svelte'

const KEY = 'dendronotes.tasks'

/** Where a new task goes: a note of its own, or the open note. */
export type TaskTarget = 'tasks' | 'open'

function remembered(): { show: TaskShow; grouping: TaskGrouping; every: boolean; target: TaskTarget } {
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

class TaskView {
  private start = remembered()
  show = $state<TaskShow>(this.start.show)
  grouping = $state<TaskGrouping>(this.start.grouping)
  /** Also checkboxes without #task or a due date. */
  every = $state(this.start.every)
  target = $state<TaskTarget>(this.start.target)
  filter = $state('')
  /** The one group shown (its key); empty for all. */
  only = $state('')

  /** All groups, for the list on the left. */
  groups = $derived(
    tasksStore.list ? groupTasks(tasksStore.list, this.show, this.grouping, this.filter.trim(), tasksStore.today, this.every) : [],
  )
  /** The groups in the middle: the chosen one while it has tasks, else all. */
  shown = $derived.by(() => {
    const one = this.groups.filter((g) => g.key === this.only)
    return one.length ? one : this.groups
  })
  single = $derived(this.shown.length === 1 && this.shown[0]!.key === this.only)
  count = $derived(this.groups.reduce((n, g) => n + g.tasks.length, 0))
  /** Some checkboxes are left out because they are not marked as tasks. */
  hidden = $derived(
    !this.every && !!tasksStore.list && tasksStore.list.length > 0 && groupTasks(tasksStore.list, 'all', 'note', '', tasksStore.today).length === 0,
  )

  remember(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify({ show: this.show, grouping: this.grouping, every: this.every, target: this.target }))
    } catch {
      // private mode: the choice is not kept
    }
  }
}

export const taskView = new TaskView()
