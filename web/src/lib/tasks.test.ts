import { describe, expect, it } from 'vitest'
import type { Task } from './api/soma'
import { addDays, dueKind, groupTasks, matchesFilter, taskLabel } from './tasks'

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
    expect(dueKind('2026-12-10', today)).toBe('soon')
    expect(dueKind('2026-12-11', today)).toBe('later')
  })

  it('shows the text without the date', () => {
    expect(taskLabel('Buy seeds 📅 2026-12-05 #garden')).toBe('Buy seeds #garden')
    expect(taskLabel('Water [due:: 2026-12-07] beds')).toBe('Water beds')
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
      task('A.md', 2, 'soon', { due: '2026-12-08' }),
      task('C.md', 0, 'no date'),
      task('A.md', 0, 'no date either'),
      task('A.md', 5, 'finished', { done: true }),
    ]
    const byDate = groupTasks(tasks, 'all', 'date', '', today)
    expect(byDate.map((g) => [g.kind, g.tasks.map((t) => t.text)])).toEqual([
      ['overdue', ['late']],
      ['today', ['today']],
      ['soon', ['soon']],
      ['none', ['no date either', 'no date']],
      ['done', ['finished']],
    ])
    expect(groupTasks(tasks, 'open', 'date', '', today).some((g) => g.kind === 'done')).toBe(false)
    expect(groupTasks(tasks, 'done', 'date', '', today).map((g) => g.kind)).toEqual(['done'])
    const byNote = groupTasks(tasks, 'open', 'note', '', today)
    expect(byNote.map((g) => [g.key, g.tasks.length])).toEqual([
      ['A.md', 3],
      ['B.md', 1],
      ['C.md', 1],
    ])
  })
})
