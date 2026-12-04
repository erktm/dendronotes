// Dates in Moment.js tokens as Obsidian writes them (YYYY-MM-DD, dddd, [W]ww
// …), for the names of daily notes and the placeholders of templates. Names
// of months and days are English (Moment's default locale), so the same day
// gets the same name in every browser.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** The tokens, longest first, so "MMMM" wins over "MM". */
const TOKENS = [
  'YYYY', 'GGGG', 'gggg', 'MMMM', 'DDDD', 'dddd',
  'MMM', 'DDD', 'ddd',
  'YY', 'GG', 'gg', 'MM', 'Mo', 'DD', 'Do', 'dd', 'do', 'WW', 'Wo', 'ww', 'wo', 'HH', 'hh', 'kk', 'mm', 'ss', 'Qo',
  'M', 'D', 'd', 'E', 'e', 'W', 'w', 'Q', 'H', 'h', 'k', 'm', 's', 'A', 'a', 'X', 'x',
]

type Part = { token: string } | { text: string }

/** Splits a format into tokens and literal text ([escaped] parts included). */
export function tokenize(format: string): Part[] {
  const parts: Part[] = []
  let text = ''
  for (let i = 0; i < format.length; ) {
    if (format[i] === '[') {
      const end = format.indexOf(']', i + 1)
      if (end > i) {
        text += format.slice(i + 1, end)
        i = end + 1
        continue
      }
    }
    const token = TOKENS.find((t) => format.startsWith(t, i))
    if (token) {
      if (text) parts.push({ text })
      text = ''
      parts.push({ token })
      i += token.length
    } else {
      text += format[i]
      i++
    }
  }
  if (text) parts.push({ text })
  return parts
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0')

function ordinal(n: number): string {
  const tens = n % 100
  if (tens >= 11 && tens <= 13) return `${n}th`
  return n + (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')
}

const DAY_MS = 86_400_000

/** Days since 1970-01-01 of the calendar date (time zone and DST left out). */
const dayNumber = (y: number, m: number, d: number) => Math.round(Date.UTC(y, m, d) / DAY_MS)

function dayOfYear(date: Date): number {
  return dayNumber(date.getFullYear(), date.getMonth(), date.getDate()) - dayNumber(date.getFullYear(), 0, 1) + 1
}

/** ISO 8601 week and its year (weeks start on Monday, week 1 holds the 4th of January). */
function isoWeek(date: Date): { year: number; week: number } {
  const day = dayNumber(date.getFullYear(), date.getMonth(), date.getDate())
  const weekday = (date.getDay() + 6) % 7 // Monday 0
  const thursday = day - weekday + 3
  const year = new Date(thursday * DAY_MS).getUTCFullYear()
  return { year, week: Math.floor((thursday - dayNumber(year, 0, 1)) / 7) + 1 }
}

/** Week of the year as Moment's English locale counts it (Sunday first, week 1 holds the 1st of January). */
function localeWeek(date: Date): { year: number; week: number } {
  const day = dayNumber(date.getFullYear(), date.getMonth(), date.getDate())
  const saturday = day - date.getDay() + 6
  const year = new Date(saturday * DAY_MS).getUTCFullYear()
  const jan1 = dayNumber(year, 0, 1)
  const firstSunday = jan1 - new Date(jan1 * DAY_MS).getUTCDay()
  return { year, week: Math.floor((day - firstSunday) / 7) + 1 }
}

function formatToken(token: string, date: Date): string {
  const y = date.getFullYear()
  const mo = date.getMonth()
  const d = date.getDate()
  const wd = date.getDay()
  const h = date.getHours()
  switch (token) {
    case 'YYYY': return pad(y, 4)
    case 'YY': return pad(y % 100)
    case 'GGGG': return pad(isoWeek(date).year, 4)
    case 'GG': return pad(isoWeek(date).year % 100)
    case 'gggg': return pad(localeWeek(date).year, 4)
    case 'gg': return pad(localeWeek(date).year % 100)
    case 'Q': return String(Math.floor(mo / 3) + 1)
    case 'Qo': return ordinal(Math.floor(mo / 3) + 1)
    case 'M': return String(mo + 1)
    case 'MM': return pad(mo + 1)
    case 'Mo': return ordinal(mo + 1)
    case 'MMM': return MONTHS[mo]!.slice(0, 3)
    case 'MMMM': return MONTHS[mo]!
    case 'D': return String(d)
    case 'DD': return pad(d)
    case 'Do': return ordinal(d)
    case 'DDD': return String(dayOfYear(date))
    case 'DDDD': return pad(dayOfYear(date), 3)
    case 'd': return String(wd)
    case 'do': return ordinal(wd)
    case 'dd': return DAYS[wd]!.slice(0, 2)
    case 'ddd': return DAYS[wd]!.slice(0, 3)
    case 'dddd': return DAYS[wd]!
    case 'E': return String(wd || 7)
    case 'e': return String(wd)
    case 'W': return String(isoWeek(date).week)
    case 'WW': return pad(isoWeek(date).week)
    case 'Wo': return ordinal(isoWeek(date).week)
    case 'w': return String(localeWeek(date).week)
    case 'ww': return pad(localeWeek(date).week)
    case 'wo': return ordinal(localeWeek(date).week)
    case 'H': return String(h)
    case 'HH': return pad(h)
    case 'h': return String(h % 12 || 12)
    case 'hh': return pad(h % 12 || 12)
    case 'k': return String(h || 24)
    case 'kk': return pad(h || 24)
    case 'm': return String(date.getMinutes())
    case 'mm': return pad(date.getMinutes())
    case 's': return String(date.getSeconds())
    case 'ss': return pad(date.getSeconds())
    case 'A': return h < 12 ? 'AM' : 'PM'
    case 'a': return h < 12 ? 'am' : 'pm'
    case 'X': return String(Math.floor(date.getTime() / 1000))
    case 'x': return String(date.getTime())
    default: return token
  }
}

/** Formats a date (local time) with Moment.js tokens. */
export function formatDate(date: Date, format: string): string {
  return tokenize(format)
    .map((p) => ('text' in p ? p.text : formatToken(p.token, date)))
    .join('')
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const names = (list: string[], len?: number) => `(${list.map((n) => escape(len ? n.slice(0, len) : n)).join('|')})`

/** What a token matches when a name is read back. */
function tokenPattern(token: string): string {
  switch (token) {
    case 'YYYY': case 'GGGG': case 'gggg': return '(\\d{4})'
    case 'DDDD': return '(\\d{3})'
    case 'MMMM': return names(MONTHS)
    case 'MMM': return names(MONTHS, 3)
    case 'dddd': return names(DAYS)
    case 'ddd': return names(DAYS, 3)
    case 'dd': return names(DAYS, 2)
    case 'Mo': case 'Do': case 'Wo': case 'wo': case 'Qo': case 'do': return '(\\d{1,2}(?:st|nd|rd|th))'
    case 'A': return '(AM|PM)'
    case 'a': return '(am|pm)'
    case 'X': case 'x': return '(\\d+)'
    case 'DDD': return '(\\d{1,3})'
    default: return token.length === 2 ? '(\\d{2})' : '(\\d{1,2})'
  }
}

/**
 * Reads a date back from text made with format; null unless the text is
 * exactly what the format makes for that day. Formats need a year and a month
 * and day (or the day of the year).
 */
export function parseDate(text: string, format: string): Date | null {
  const parts = tokenize(format)
  const re = new RegExp('^' + parts.map((p) => ('text' in p ? escape(p.text) : tokenPattern(p.token))).join('') + '$')
  const m = re.exec(text)
  if (!m) return null
  let year: number | null = null
  let month: number | null = null
  let day: number | null = null
  let yday: number | null = null
  let i = 1
  for (const p of parts) {
    if ('text' in p) continue
    const v = m[i++]!
    const n = parseInt(v, 10)
    switch (p.token) {
      case 'YYYY': year = n; break
      case 'YY': year = 2000 + n; break
      case 'M': case 'MM': case 'Mo': month = n - 1; break
      case 'MMMM': month = MONTHS.indexOf(v); break
      case 'MMM': month = MONTHS.findIndex((x) => x.startsWith(v)); break
      case 'D': case 'DD': case 'Do': day = n; break
      case 'DDD': case 'DDDD': yday = n; break
    }
  }
  if (year === null) return null
  let date: Date
  if (month !== null && day !== null) date = new Date(year, month, day)
  else if (yday !== null) date = new Date(year, 0, yday)
  else return null
  return formatDate(date, format) === text ? date : null
}

/** The same calendar day plus n days (DST safe). */
export function addDays(date: Date, n: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n)
}

/** Midnight of the day. */
export function startOfDay(date: Date): Date {
  return addDays(date, 0)
}

function add(date: Date, n: number, unit: string): Date {
  const d = new Date(date)
  switch (unit) {
    case 'y': case 'Y': d.setFullYear(d.getFullYear() + n); break
    case 'q': case 'Q': d.setMonth(d.getMonth() + 3 * n); break
    case 'M': d.setMonth(d.getMonth() + n); break
    case 'w': case 'W': d.setDate(d.getDate() + 7 * n); break
    case 'd': case 'D': d.setDate(d.getDate() + n); break
    case 'h': case 'H': d.setHours(d.getHours() + n); break
    case 'm': d.setMinutes(d.getMinutes() + n); break
    case 's': case 'S': d.setSeconds(d.getSeconds() + n); break
  }
  return d
}

export interface TemplateContext {
  /** The new note's name (without extension). */
  title: string
  /** The day the note is for: today, or a daily note's day. */
  date: Date
  /** Now (the time of day placeholders show). */
  now: Date
  /** What {{date}} shows (Obsidian: YYYY-MM-DD; for daily notes their name). */
  dateFormat?: string
  /** What {{time}} shows. */
  timeFormat?: string
  /** For daily notes: {{yesterday}} and {{tomorrow}} in their name format. */
  dailyFormat?: string
}

/**
 * Fills the placeholders of a template as Obsidian does: {{title}},
 * {{date}}, {{time}}, {{date:FORMAT}}, {{time:FORMAT}}, offsets such as
 * {{date+1d:FORMAT}}, and {{yesterday}} / {{tomorrow}} for daily notes. Case
 * and spaces inside the braces do not matter; anything else stays as written.
 */
export function fillTemplate(content: string, ctx: TemplateContext): string {
  const dateFormat = ctx.dateFormat ?? 'YYYY-MM-DD'
  const timeFormat = ctx.timeFormat ?? 'HH:mm'
  // The day of the note at the time of day it is made.
  const at = new Date(ctx.date.getFullYear(), ctx.date.getMonth(), ctx.date.getDate(), ctx.now.getHours(), ctx.now.getMinutes(), ctx.now.getSeconds())
  return content.replace(
    /{{\s*(title|date|time|yesterday|tomorrow)\s*(?:([+-]\d{1,4})\s*([yqmwdhs]))?\s*(?::(.*?))?\s*}}/gi,
    (whole, word: string, delta: string | undefined, unit: string | undefined, format: string | undefined) => {
      const kind = word.toLowerCase()
      if (kind === 'title') return delta || format !== undefined ? whole : ctx.title
      if (kind === 'yesterday' || kind === 'tomorrow') {
        if (delta || format !== undefined) return whole
        return formatDate(addDays(ctx.date, kind === 'yesterday' ? -1 : 1), ctx.dailyFormat ?? dateFormat)
      }
      const base = kind === 'time' && !delta && format === undefined ? ctx.now : at
      const when = delta && unit ? add(base, parseInt(delta, 10), unit) : base
      const f = format?.trim() || (kind === 'time' ? timeFormat : dateFormat)
      return formatDate(when, f)
    },
  )
}
