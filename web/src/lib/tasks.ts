// The task overview: tasks of all notes (from the server's index), filtered
// and grouped by when they are due or by note. Days are local calendar days
// written as YYYY-MM-DD, so they compare as strings.

import type { Task } from './api/soma'
import { displayName } from './paths'

export type TaskShow = 'open' | 'done' | 'all'
export type TaskGrouping = 'date' | 'note'
export type DueKind = 'overdue' | 'today' | 'soon' | 'later' | 'none'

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

export function dueKind(due: string | undefined, today: string): DueKind {
  if (!due) return 'none'
  if (due < today) return 'overdue'
  if (due === today) return 'today'
  if (due <= addDays(today, 7)) return 'soon'
  return 'later'
}

// The due date as written: "📅 2026-12-05" or "[due:: 2026-12-05]".
const DUE = /\s*(?:📅️?[ \t]*|\[due::[ \t]*)\d{4}-\d{2}-\d{2}\]?/gu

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
