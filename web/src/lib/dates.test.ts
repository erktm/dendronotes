import { describe, expect, it } from 'vitest'
import { fillTemplate, formatDate, parseDate, tokenize } from './dates'
import { DEFAULT_SETTINGS } from './api/settings'
import { adjacentDaily, dailyContext, dailyDate, dailyPath, dailyProblem, templatesOf } from './daily'

// Thursday, 3 December 2026, 09:05:07 local time.
const day = new Date(2026, 11, 3, 9, 5, 7)

describe('formatDate', () => {
  it('writes the Moment.js tokens Obsidian uses', () => {
    expect(formatDate(day, 'YYYY-MM-DD')).toBe('2026-12-03')
    expect(formatDate(day, 'dddd, MMMM Do YYYY')).toBe('Thursday, December 3rd 2026')
    expect(formatDate(day, 'ddd D MMM YY')).toBe('Thu 3 Dec 26')
    expect(formatDate(day, 'dd M/D')).toBe('Th 12/3')
    expect(formatDate(day, 'DDDD DDD Q Qo')).toBe('337 337 4 4th')
    expect(formatDate(day, 'E e d')).toBe('4 4 4')
    expect(formatDate(day, 'HH:mm:ss h:mm A hh a kk')).toBe('09:05:07 9:05 AM 09 am 09')
    expect(formatDate(new Date(2026, 0, 1, 0, 0), 'H k h A')).toBe('0 24 12 AM')
    expect(formatDate(new Date(2026, 0, 1, 13, 0), 'h a')).toBe('1 pm')
  })
  it('keeps [escaped] text and characters that are no tokens', () => {
    expect(formatDate(day, '[Week] WW, [day] D')).toBe('Week 49, day 3')
    expect(formatDate(day, 'YYYY/MM/YYYY-MM-DD')).toBe('2026/12/2026-12-03')
    expect(formatDate(day, '[[YYYY]] - ')).toBe('[YYYY] - ')
    expect(formatDate(day, 'YYYY [foo')).toBe('2026 [foo')
  })
  it('counts ISO weeks and the weeks of the English locale', () => {
    expect(formatDate(day, 'GGGG-[W]WW gggg-[w]ww')).toBe('2026-W49 2026-w49')
    // 2026 starts on a Thursday: it has 53 ISO weeks.
    expect(formatDate(new Date(2026, 11, 31), 'GGGG-[W]WW gggg-ww')).toBe('2026-W53 2027-01')
    expect(formatDate(new Date(2027, 0, 1), 'GGGG-[W]WW W Wo')).toBe('2026-W53 53 53rd')
    expect(formatDate(new Date(2021, 0, 3), 'GGGG-WW gggg-ww w')).toBe('2020-53 2021-02 2')
    expect(formatDate(new Date(2021, 0, 4), 'GGGG-WW')).toBe('2021-01')
  })
  it('writes ordinals', () => {
    const days = [1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 31].map((d) => formatDate(new Date(2026, 0, d), 'Do'))
    expect(days).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '31st'])
  })
  it('splits formats into tokens and text', () => {
    expect(tokenize('YYYY-[W]WW')).toEqual([{ token: 'YYYY' }, { text: '-W' }, { token: 'WW' }])
  })
})

describe('parseDate', () => {
  it('reads back what the format makes', () => {
    expect(parseDate('2026-12-03', 'YYYY-MM-DD')).toEqual(new Date(2026, 11, 3))
    expect(parseDate('2026/12/2026-12-03 Thursday', 'YYYY/MM/YYYY-MM-DD dddd')).toEqual(new Date(2026, 11, 3))
    expect(parseDate('December 3rd, 2026', 'MMMM Do, YYYY')).toEqual(new Date(2026, 11, 3))
    expect(parseDate('3 Dec 26', 'D MMM YY')).toEqual(new Date(2026, 11, 3))
    expect(parseDate('2026-337', 'YYYY-DDDD')).toEqual(new Date(2026, 11, 3))
  })
  it('refuses text the format would not make', () => {
    expect(parseDate('2026-12-03 Friday', 'YYYY-MM-DD dddd')).toBeNull()
    expect(parseDate('2026-13-01', 'YYYY-MM-DD')).toBeNull()
    expect(parseDate('2026-02-30', 'YYYY-MM-DD')).toBeNull()
    expect(parseDate('2026-1-3', 'YYYY-MM-DD')).toBeNull()
    expect(parseDate('Notes 2026-12-03', 'YYYY-MM-DD')).toBeNull()
    expect(parseDate('Meeting', 'YYYY-MM-DD')).toBeNull()
  })
  it('needs a day', () => {
    expect(parseDate('2026-W49', 'GGGG-[W]WW')).toBeNull()
    expect(parseDate('2026-12', 'YYYY-MM')).toBeNull()
  })
})

describe('fillTemplate', () => {
  it('fills the placeholders of Obsidian templates', () => {
    const template = [
      '# {{title}}',
      'Created {{date}} {{time}}',
      '{{date:dddd, D MMMM}} / {{ DATE : YYYY }} / {{time:h:mm A}}',
      'Next week: {{date+7d:YYYY-MM-DD}}, last month: {{date-1M:MMMM}}, soon: {{time+30m}}',
      '{{unknown}} {{title:x}} {date}',
    ].join('\n')
    expect(fillTemplate(template, { title: 'Meeting', date: day, now: day })).toBe(
      [
        '# Meeting',
        'Created 2026-12-03 09:05',
        'Thursday, 3 December / 2026 / 9:05 AM',
        'Next week: 2026-12-10, last month: November, soon: 09:35',
        '{{unknown}} {{title:x}} {date}',
      ].join('\n'),
    )
  })
  it('uses the formats it is given', () => {
    expect(fillTemplate('{{date}} {{time}}', { title: '', date: day, now: day, dateFormat: 'D.M.YYYY', timeFormat: 'HH.mm' })).toBe('3.12.2026 09.05')
  })
  it('fills daily notes with their day, linking the days around it', () => {
    const s = { ...DEFAULT_SETTINGS, dailyFormat: 'YYYY/MM/YYYY-MM-DD' }
    const monday = new Date(2026, 10, 30)
    const now = new Date(2026, 11, 3, 14, 30)
    const out = fillTemplate('# {{title}}\n[[{{yesterday}}]] · [[{{tomorrow}}]]\n{{date}} {{date:dddd HH:mm}} {{time}}', dailyContext(s, monday, now))
    expect(out).toBe('# 2026-11-30\n[[2026-11-29]] · [[2026-12-01]]\n2026-11-30 Monday 14:30 14:30')
  })
})

describe('daily notes', () => {
  const s = DEFAULT_SETTINGS
  it('are found by their day', () => {
    expect(dailyPath(s, day)).toBe('Journal/2026-12-03.md')
    expect(dailyPath({ ...s, dailyFolder: '', dailyFormat: 'YYYY/MMMM/D' }, day)).toBe('2026/December/3.md')
    expect(dailyDate(s, 'Journal/2026-12-03.md')).toEqual(new Date(2026, 11, 3))
    expect(dailyDate(s, '2026-12-03.md')).toBeNull()
    expect(dailyDate(s, 'Journal/Ideas.md')).toBeNull()
    expect(dailyDate(s, 'Journal/2026-12-03.txt')).toBeNull()
    expect(dailyDate({ ...s, dailyFolder: '' }, '2026-12-03.md')).toEqual(new Date(2026, 11, 3))
  })
  it('lead to the next and previous existing one', () => {
    const notes = ['Journal/2026-12-01.md', 'Journal/2026-11-20.md', 'Journal/2026-12-07.md', 'Journal/Plan.md', 'Other/2026-12-02.md']
    expect(adjacentDaily(s, notes, day, -1)).toBe('Journal/2026-12-01.md')
    expect(adjacentDaily(s, notes, day, 1)).toBe('Journal/2026-12-07.md')
    expect(adjacentDaily(s, notes, new Date(2026, 10, 20), -1)).toBeNull()
    expect(adjacentDaily(s, notes, new Date(2026, 11, 1), -1)).toBe('Journal/2026-11-20.md')
    expect(adjacentDaily(s, notes, new Date(2026, 11, 7), 1)).toBeNull()
  })
  it('report formats that make no valid name', () => {
    expect(dailyProblem(s, day)).toBeNull()
    expect(dailyProblem({ ...s, dailyFormat: 'YYYY/ ' }, day)).not.toBeNull()
  })
})

describe('templates', () => {
  it('are the notes in the templates folder', () => {
    const notes = ['Templates/Meeting.md', 'Templates Old/x.md', 'Daily.md', 'Templates/Work/Standup.md', 'Templates/Book.md']
    expect(templatesOf(DEFAULT_SETTINGS, notes)).toEqual(['Templates/Book.md', 'Templates/Meeting.md', 'Templates/Work/Standup.md'])
  })
})
