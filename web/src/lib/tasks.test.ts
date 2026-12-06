import { describe, expect, it } from 'vitest'
import type { Task } from './api/soma'
import { SOON_DAYS, addDays, daysBetween, dueDates, dueKind, dueText, groupTasks, isMarked, matchesFilter, taskLabel, taskStatus } from './tasks'

const task = (path: string, line: number, text: string, extra: Partial<Task> = {}): Task => ({
  path,
  line,
  done: false,
  text,
  raw: `- [ ] ${text}`,
  tags: [],
  ...extra,
})

describe('the task overview', () => {
  const today = '2026-12-03'

  it('knows when a task is due', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(dueKind(undefined, today)).toBe('none')
    expect(dueKind('2026-12-02', today)).toBe('overdue')
    expect(dueKind('2026-12-03', today)).toBe('today')
    expect(SOON_DAYS).toBe(3)
    expect(dueKind('2026-12-04', today)).toBe('soon')
    expect(dueKind('2026-12-06', today)).toBe('soon')
    expect(dueKind('2026-12-07', today)).toBe('later')
  })

  it('knows where a task stands and says so', () => {
    expect(taskStatus({ done: true, due: '2026-12-01' }, today)).toBe('done')
    expect(taskStatus({ done: false, due: '2026-12-01' }, today)).toBe('overdue')
    expect(taskStatus({ done: false }, today)).toBe('none')
    expect(daysBetween('2026-12-31', '2027-01-02')).toBe(2)
    expect(daysBetween('2026-03-30', '2026-03-28')).toBe(-2)
    // Summer time starts on March 29, 2026 in Europe: still whole days.
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2)
    expect(dueText('2026-12-02', today)).toBe('Overdue by 1 day')
    expect(dueText('2026-11-30', today)).toBe('Overdue by 3 days')
    expect(dueText('2026-12-03', today)).toBe('Due today')
    expect(dueText('2026-12-04', today)).toBe('Due tomorrow')
    expect(dueText('2026-12-13', today)).toBe('Due in 10 days')
  })

  it('finds the due dates in a task’s text', () => {
    expect(dueDates('Pay 📅 2026-12-24 then [due:: 2027-01-02] and [due:: 2027-01-03')).toEqual([
      { from: 4, to: 17, day: '2026-12-24' },
      { from: 23, to: 41, day: '2027-01-02' },
    ])
    expect(dueDates('Plain text 2026-12-24')).toEqual([])
  })

  it('shows the text without the date and #task', () => {
    expect(taskLabel('Buy seeds 📅 2026-12-05 #garden')).toBe('Buy seeds #garden')
    expect(taskLabel('Water [due:: 2026-12-07] beds')).toBe('Water beds')
    expect(taskLabel('Call the plumber #task')).toBe('Call the plumber')
    expect(taskLabel('#Task fix #tasks')).toBe('fix #tasks')
  })

  it('counts a checkbox as a task only with #task or a due date', () => {
    expect(isMarked(task('A.md', 0, 'Milk'))).toBe(false)
    expect(isMarked(task('A.md', 0, 'Milk #shop', { tags: ['shop'] }))).toBe(false)
    expect(isMarked(task('A.md', 0, 'Call #task', { tags: ['task'] }))).toBe(true)
    expect(isMarked(task('A.md', 0, 'Pay', { due: '2026-12-24' }))).toBe(true)
    const all = [task('A.md', 0, 'Milk'), task('A.md', 1, 'Pay', { due: '2026-12-24' })]
    expect(groupTasks(all, 'open', 'note', '', today).flatMap((g) => g.tasks.map((t) => t.text))).toEqual(['Pay'])
    expect(groupTasks(all, 'open', 'note', '', today, true).flatMap((g) => g.tasks.map((t) => t.text))).toEqual(['Milk', 'Pay'])
  })

  it('filters by words and tags, nested tags included', () => {
    const t = task('Garden/Plan.md', 0, 'Water the beds', { tags: ['garden/beds'] })
    expect(matchesFilter(t, '')).toBe(true)
    expect(matchesFilter(t, 'water PLAN')).toBe(true)
    expect(matchesFilter(t, '#garden')).toBe(true)
    expect(matchesFilter(t, '#garden/beds')).toBe(true)
    expect(matchesFilter(t, '#gard')).toBe(false)
    expect(matchesFilter(t, 'water #shop')).toBe(false)
  })

  it('groups by when they are due, or by note', () => {
    const tasks = [
      task('B.md', 3, 'late', { due: '2026-12-01' }),
      task('A.md', 1, 'today', { due: today }),
      task('A.md', 2, 'soon', { due: '2026-12-05' }),
      task('C.md', 0, 'no date'),
      task('A.md', 0, 'no date either'),
      task('A.md', 5, 'finished', { done: true }),
    ]
    const byDate = groupTasks(tasks, 'all', 'date', '', today, true)
    expect(byDate.map((g) => [g.kind, g.tasks.map((t) => t.text)])).toEqual([
      ['overdue', ['late']],
      ['today', ['today']],
      ['soon', ['soon']],
      ['none', ['no date either', 'no date']],
      ['done', ['finished']],
    ])
    expect(groupTasks(tasks, 'open', 'date', '', today, true).some((g) => g.kind === 'done')).toBe(false)
    expect(groupTasks(tasks, 'done', 'date', '', today, true).map((g) => g.kind)).toEqual(['done'])
    const byNote = groupTasks(tasks, 'open', 'note', '', today, true)
    expect(byNote.map((g) => [g.key, g.tasks.length])).toEqual([
      ['A.md', 3],
      ['B.md', 1],
      ['C.md', 1],
    ])
  })
})
