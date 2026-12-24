// What the calendar shows, shared by its three columns: the months on the
// left, the days in the middle and the tasks of the chosen day on the right.

import { type CalendarMode, tasksByDay } from '../calendar'
import { isMarked, matchesFilter } from '../tasks'
import { tasksStore } from './tasks.svelte'

const KEY = 'dendronotes.calendar'

function remembered(): { mode: CalendarMode; done: boolean } {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return { mode: ['day', 'week', 'month'].includes(v.mode) ? v.mode : 'month', done: v.done === true }
  } catch {
    return { mode: 'month', done: false }
  }
}

class CalendarView {
  private start = remembered()
  mode = $state<CalendarMode>(this.start.mode)
  showDone = $state(this.start.done)
  filter = $state('')
  /** The day the view is about: shown alone, or chosen within its week or month. */
  day = $state(tasksStore.today)

  /** Marked tasks with a date: the calendar's tasks before filtering. */
  dated = $derived((tasksStore.list ?? []).filter((t) => !!t.due && isMarked(t)))
  shown = $derived(this.dated.filter((t) => (this.showDone || !t.done) && matchesFilter(t, this.filter.trim())))
  byDay = $derived(tasksByDay(this.shown))
  overdue = $derived(this.shown.filter((t) => !t.done && t.due! < tasksStore.today))

  remember(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify({ mode: this.mode, done: this.showDone }))
    } catch {
      // private mode: the choice is not kept
    }
  }
}

export const calendarView = new CalendarView()
