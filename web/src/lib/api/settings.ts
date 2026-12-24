// A soma's settings for templates, daily notes and what it shows: the same for everyone
// with access, kept on the server (never in the soma); editors change them.
import { request } from './client'
import { somaBase } from './base'

export interface SomaSettings {
  /** The folder whose notes are offered as templates. */
  templatesFolder: string
  /** Where daily notes go ('' for the top level). */
  dailyFolder: string
  /** A daily note's name in Moment.js tokens; a slash makes folders by date. */
  dailyFormat: string
  /** The note a new daily note starts from ('' for none). */
  dailyTemplate: string
  /** The soma has a task overview. */
  tasks: boolean
  /** The soma has a calendar. */
  calendar: boolean
}

/** What applies until an editor changes it (the same as the server's). */
export const DEFAULT_SETTINGS: SomaSettings = {
  templatesFolder: 'Templates',
  dailyFolder: 'Journal',
  dailyFormat: 'YYYY-MM-DD',
  dailyTemplate: '',
  tasks: true,
  calendar: true,
}

export const getSettings = () => request<SomaSettings>('GET', `${somaBase()}/settings`)

export const putSettings = (s: Partial<SomaSettings>) => request<SomaSettings>('PUT', `${somaBase()}/settings`, { body: s })
