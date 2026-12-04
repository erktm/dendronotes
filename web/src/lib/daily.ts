// Daily notes and templates of a soma (its settings come from the server).
import type { SomaSettings } from './api/settings'
import { basename, isInside, join, nameProblem } from './paths'
import { addDays, formatDate, parseDate, type TemplateContext } from './dates'

/** The format of a daily note's name without the folders it makes by date. */
export function nameFormat(s: SomaSettings): string {
  return basename(s.dailyFormat)
}

/** Where the daily note of a day lies. */
export function dailyPath(s: SomaSettings, date: Date): string {
  return join(s.dailyFolder, `${formatDate(date, s.dailyFormat)}.md`)
}

/** Why the format makes no usable name for the day, or null. */
export function dailyProblem(s: SomaSettings, date: Date): string | null {
  for (const part of formatDate(date, s.dailyFormat).split('/')) {
    const problem = nameProblem(part)
    if (problem) return problem
  }
  return null
}

/** The day a note is the daily note of, or null for other notes. */
export function dailyDate(s: SomaSettings, path: string): Date | null {
  if (!path.endsWith('.md')) return null
  const prefix = s.dailyFolder ? `${s.dailyFolder}/` : ''
  if (!path.startsWith(prefix)) return null
  return parseDate(path.slice(prefix.length, -3), s.dailyFormat)
}

/**
 * The existing daily note before (step -1) or after (step 1) the given day,
 * as Obsidian's "previous/next daily note" find it; null if there is none.
 */
export function adjacentDaily(s: SomaSettings, notes: readonly string[], date: Date, step: 1 | -1): string | null {
  const from = date.getTime()
  let best: { path: string; time: number } | null = null
  for (const path of notes) {
    const d = dailyDate(s, path)
    if (!d) continue
    const t = d.getTime()
    if (step === 1 ? t <= from : t >= from) continue
    if (!best || (step === 1 ? t < best.time : t > best.time)) best = { path, time: t }
  }
  return best?.path ?? null
}

/** The notes offered as templates: those in the templates folder, by path. */
export function templatesOf(s: SomaSettings, notes: readonly string[]): string[] {
  return notes.filter((p) => isInside(p, s.templatesFolder) && p !== s.templatesFolder).sort((a, b) => a.localeCompare(b))
}

/** A template as menus show it: its path in the templates folder, without ".md". */
export function templateLabel(s: SomaSettings, path: string): string {
  const inside = path.startsWith(`${s.templatesFolder}/`) ? path.slice(s.templatesFolder.length + 1) : path
  return inside.replace(/\.md$/i, '')
}

/** How a daily note's placeholders are filled: {{date}} and {{title}} are its name. */
export function dailyContext(s: SomaSettings, date: Date, now: Date): TemplateContext {
  const format = nameFormat(s)
  return { title: formatDate(date, format), date, now, dateFormat: format, dailyFormat: format }
}

export { addDays }
