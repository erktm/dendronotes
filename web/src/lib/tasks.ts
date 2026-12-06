// The task overview: tasks of all notes (from the server's index), filtered
// and grouped by when they are due or by note. Days are local calendar days
// written as YYYY-MM-DD, so they compare as strings.

import type { Task } from './api/soma'
import { displayName } from './paths'
import { strings } from './strings'

export type TaskShow = 'open' | 'done' | 'all'
export type TaskGrouping = 'date' | 'note'
export type DueKind = 'overdue' | 'today' | 'soon' | 'later' | 'none'
/** Where a task stands: done, or when it is due. */
export type TaskStatus = DueKind | 'done'

/** A task counts as due soon this many days ahead (today not included). */
export const SOON_DAYS = 3

export interface TaskGroup {
  key: string
  /** A DueKind or 'done' (grouped by date), or the note's path (grouped by note). */
  kind: DueKind | 'done' | 'note'
  tasks: Task[]
}

const pad = (n: number) => String(n).padStart(2, '0')

/** A day as YYYY-MM-DD in local time. */
export function localDay(d = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** The day n days after day. */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return localDay(new Date(y!, m! - 1, d! + n))
}

/** The number of days from one day to another (negative when it lies before). */
export function daysBetween(from: string, to: string): number {
  const utc = (day: string) => {
    const [y, m, d] = day.split('-').map(Number)
    return Date.UTC(y!, m! - 1, d!)
  }
  return Math.round((utc(to) - utc(from)) / 86_400_000)
}

export function dueKind(due: string | undefined, today: string): DueKind {
  if (!due) return 'none'
  if (due < today) return 'overdue'
  if (due === today) return 'today'
  if (due <= addDays(today, SOON_DAYS)) return 'soon'
  return 'later'
}

/** How a due date stands to today, in words: "Overdue by 2 days", "Due in 3 days". */
export function dueText(due: string, today: string): string {
  const days = daysBetween(today, due)
  const s = strings.tasks.status
  if (days < 0) return s.overdue(-days)
  if (days === 0) return s.today
  if (days === 1) return s.tomorrow
  return s.inDays(days)
}

/** Where a task stands: done, or when it is due. */
export function taskStatus(task: Pick<Task, 'done' | 'due'>, today: string): TaskStatus {
  return task.done ? 'done' : dueKind(task.due, today)
}

// The due date as written: "📅 2026-12-05" or "[due:: 2026-12-05]".
const DUE = /\s*(?:📅️?[ \t]*|\[due::[ \t]*)\d{4}-\d{2}-\d{2}\]?/gu

/**
 * The due dates in a task's text, as written ("📅 2026-12-05" or
 * "[due:: 2026-12-05]"): offsets into the text and the day. Editor and
 * reading view mark them with the task's status.
 */
export function dueDates(text: string): { from: number; to: number; day: string }[] {
  const out: { from: number; to: number; day: string }[] = []
  for (const m of text.matchAll(/(?:📅️?[ \t]*|\[due::[ \t]*)(\d{4}-\d{2}-\d{2})(?:\])?/gu)) {
    if (m[0].startsWith('[') && !m[0].endsWith(']')) continue
    out.push({ from: m.index, to: m.index + m[0].length, day: m[1]! })
  }
  return out
}

/** The tag that makes a checkbox a task (with a due date it is one anyway). */
export const TASK_TAG = 'task'

/**
 * Whether a checkbox is meant as a task: it has a due date or #task. Other
 * checkboxes (a shopping list, a checklist in a note) stay out of the overview
 * unless all are shown.
 */
export function isMarked(task: Task): boolean {
  return !!task.due || task.tags.some((t) => t.toLowerCase() === TASK_TAG)
}

/** The task's text without its due date and #task, which show otherwise. */
export function taskLabel(text: string): string {
  return text
    .replace(DUE, '')
    .replace(/(^|\s)#task(?=\s|$)/giu, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/**
 * Whether a task matches a filter: every word must be found. "#tag" matches
 * the task's tags (nested ones too: #garden finds #garden/beds); other words
 * the text or the note's name.
 */
export function matchesFilter(task: Task, filter: string): boolean {
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean)
  const tags = task.tags.map((t) => t.toLowerCase())
  const hay = `${task.text} ${task.path}`.toLowerCase()
  return words.every((w) =>
    w.startsWith('#') && w.length > 1 ? tags.some((t) => t === w.slice(1) || t.startsWith(`${w.slice(1)}/`)) : hay.includes(w),
  )
}

const DATE_ORDER: (DueKind | 'done')[] = ['overdue', 'today', 'soon', 'later', 'none', 'done']

/** The tasks to show, in groups, in the order the server sent them within each group. */
export function groupTasks(
  tasks: readonly Task[],
  show: TaskShow,
  grouping: TaskGrouping,
  filter: string,
  today: string,
  everyCheckbox = false,
): TaskGroup[] {
  const shown = tasks.filter(
    (t) => (everyCheckbox || isMarked(t)) && (show === 'all' || t.done === (show === 'done')) && matchesFilter(t, filter),
  )
  const groups = new Map<string, TaskGroup>()
  for (const t of shown) {
    const kind = grouping === 'note' ? 'note' : t.done ? 'done' : dueKind(t.due, today)
    const key = grouping === 'note' ? t.path : kind
    let g = groups.get(key)
    if (!g) groups.set(key, (g = { key, kind, tasks: [] }))
    g.tasks.push(t)
  }
  const out = [...groups.values()]
  if (grouping === 'note') {
    return out.sort((a, b) => displayName(a.key).localeCompare(displayName(b.key), undefined, { numeric: true, sensitivity: 'base' }))
  }
  for (const g of out) if (g.kind === 'note' || g.kind === 'none' || g.kind === 'done') g.tasks.sort(byNote)
  return out.sort((a, b) => DATE_ORDER.indexOf(a.kind as DueKind) - DATE_ORDER.indexOf(b.kind as DueKind))
}

function byNote(a: Task, b: Task): number {
  return a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: 'base' }) || a.line - b.line
}
