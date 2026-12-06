// The calendar of due tasks: days as local YYYY-MM-DD strings like the tasks
// themselves, weeks from Monday to Sunday (ISO 8601).

import type { Task } from './api/soma'
import { addDays, localDay } from './tasks'

export type CalendarMode = 'day' | 'week' | 'month'

function parts(day: string): [number, number, number] {
  const [y, m, d] = day.split('-').map(Number)
  return [y!, m!, d!]
}

/** The weekday of a day: 0 is Monday, 6 is Sunday. */
export function weekday(day: string): number {
  const [y, m, d] = parts(day)
  return (new Date(y, m - 1, d).getDay() + 6) % 7
}

/** The Monday of the week a day lies in. */
export function startOfWeek(day: string): string {
  return addDays(day, -weekday(day))
}

/** The seven days of the week a day lies in, Monday first. */
export function weekDays(day: string): string[] {
  const monday = startOfWeek(day)
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i))
}

/** The last day of the month a day lies in. */
export function endOfMonth(day: string): string {
  const [y, m] = parts(day)
  return localDay(new Date(y, m, 0))
}

/** The weeks a month view shows: every week that has a day of the month. */
export function monthWeeks(day: string): string[][] {
  const last = endOfMonth(day)
  const weeks: string[][] = []
  for (let monday = startOfWeek(`${day.slice(0, 7)}-01`); monday <= last; monday = addDays(monday, 7)) weeks.push(weekDays(monday))
  return weeks
}

/** Whether two days lie in the same month. */
export function sameMonth(a: string, b: string): boolean {
  return a.slice(0, 7) === b.slice(0, 7)
}

/**
 * The day the calendar moves to: a day, a week or a month earlier or later.
 * A month step keeps the day of the month where it can (January 31 becomes
 * the last day of February).
 */
export function step(day: string, mode: CalendarMode, dir: 1 | -1): string {
  if (mode === 'day') return addDays(day, dir)
  if (mode === 'week') return addDays(day, 7 * dir)
  const [y, m, d] = parts(day)
  const first = new Date(y, m - 1 + dir, 1)
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  return localDay(new Date(first.getFullYear(), first.getMonth(), Math.min(d, days)))
}

/** The first and the last day a view shows. */
export function range(day: string, mode: CalendarMode): { from: string; to: string } {
  if (mode === 'day') return { from: day, to: day }
  if (mode === 'week') return { from: startOfWeek(day), to: addDays(startOfWeek(day), 6) }
  const weeks = monthWeeks(day)
  return { from: weeks[0]![0]!, to: weeks[weeks.length - 1]![6]! }
}

/** A day as a Date at local noon, for formatting. */
export function dateOf(day: string): Date {
  const [y, m, d] = parts(day)
  return new Date(y, m - 1, d, 12)
}

const dayTitle = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
const weekTitle = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' })
const monthTitle = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' })

/** The heading of what a view shows: a day, a week or a month. */
export function rangeTitle(day: string, mode: CalendarMode): string {
  if (mode === 'day') return dayTitle.format(dateOf(day))
  if (mode === 'month') return monthTitle.format(dateOf(day))
  const { from, to } = range(day, 'week')
  return weekTitle.formatRange(dateOf(from), dateOf(to))
}

/**
 * The tasks by the day they are due, open ones before done ones and in the
 * order of their notes within each day. Tasks without a date are left out.
 */
export function tasksByDay(tasks: readonly Task[]): Map<string, Task[]> {
  const out = new Map<string, Task[]>()
  for (const t of tasks) {
    if (!t.due) continue
    let list = out.get(t.due)
    if (!list) out.set(t.due, (list = []))
    list.push(t)
  }
  for (const list of out.values()) {
    list.sort(
      (a, b) =>
        Number(a.done) - Number(b.done) ||
        a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: 'base' }) ||
        a.line - b.line,
    )
  }
  return out
}
