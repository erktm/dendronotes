import { describe, expect, it } from 'vitest'
import type { Task } from './api/soma'
import { endOfMonth, monthWeeks, range, rangeTitle, sameMonth, startOfWeek, step, tasksByDay, weekDays, weekday } from './calendar'

const task = (path: string, line: number, extra: Partial<Task> = {}): Task => ({
  path,
  line,
  done: false,
  text: 'something',
  raw: '- [ ] something',
  tags: [],
  ...extra,
})

describe('the calendar', () => {
  it('starts weeks on Monday', () => {
    expect(weekday('2026-12-07')).toBe(0) // a Monday
    expect(weekday('2026-12-06')).toBe(6) // a Sunday
    expect(startOfWeek('2026-12-06')).toBe('2026-11-30')
    expect(weekDays('2027-01-01')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'])
  })

  it('shows every week that has a day of the month', () => {
    const weeks = monthWeeks('2026-12-15')
    expect(weeks.length).toBe(5)
    expect(weeks[0]![0]).toBe('2026-11-30')
    expect(weeks[4]![6]).toBe('2027-01-03')
    // February 2027 starts on a Monday and fills four weeks exactly.
    expect(monthWeeks('2027-02-10').map((w) => w[0])).toEqual(['2027-02-01', '2027-02-08', '2027-02-15', '2027-02-22'])
    expect(monthWeeks('2026-03-01').length).toBe(6)
    expect(endOfMonth('2028-02-03')).toBe('2028-02-29')
    expect(sameMonth('2026-12-01', '2026-12-31')).toBe(true)
    expect(sameMonth('2026-11-30', '2026-12-01')).toBe(false)
  })

  it('steps by a day, a week or a month', () => {
    expect(step('2026-12-31', 'day', 1)).toBe('2027-01-01')
    expect(step('2026-12-03', 'week', -1)).toBe('2026-11-26')
    expect(step('2027-01-31', 'month', 1)).toBe('2027-02-28')
    expect(step('2027-01-15', 'month', -1)).toBe('2026-12-15')
    // Summer time starts on March 29, 2026 in Europe: days stay whole.
    expect(step('2026-03-28', 'day', 1)).toBe('2026-03-29')
    expect(step('2026-03-29', 'day', 1)).toBe('2026-03-30')
    expect(step('2026-10-25', 'week', -1)).toBe('2026-10-18')
  })

  it('knows the days a view shows and names them', () => {
    expect(range('2026-12-06', 'day')).toEqual({ from: '2026-12-06', to: '2026-12-06' })
    expect(range('2026-12-06', 'week')).toEqual({ from: '2026-11-30', to: '2026-12-06' })
    expect(range('2026-12-06', 'month')).toEqual({ from: '2026-11-30', to: '2027-01-03' })
    expect(rangeTitle('2026-12-06', 'day')).toBe('Sunday, December 6, 2026')
    expect(rangeTitle('2026-12-06', 'month')).toBe('December 2026')
    expect(rangeTitle('2026-12-06', 'week')).toMatch(/^Nov 30\s.\sDec 6, 2026$/)
  })

  it('puts tasks on the day they are due, open ones first', () => {
    const byDay = tasksByDay([
      task('B.md', 2, { due: '2026-12-06' }),
      task('A.md', 9, { due: '2026-12-06', done: true }),
      task('A.md', 4, { due: '2026-12-06' }),
      task('A.md', 1),
      task('C.md', 0, { due: '2026-12-24' }),
    ])
    expect([...byDay.keys()]).toEqual(['2026-12-06', '2026-12-24'])
    expect(byDay.get('2026-12-06')!.map((t) => `${t.path}:${t.line}`)).toEqual(['A.md:4', 'B.md:2', 'A.md:9'])
  })
})
