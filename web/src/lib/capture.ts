// Quick capture: what other apps share to dendronotes (the PWA's share
// target opens /share?title=…&text=…&url=…) goes to the end of an inbox note
// through POST /api/somas/{soma}/append/{path}. Captures made without a
// connection wait in this browser and are sent once it is back.

import { nameProblem, withNoteExtension } from './paths'

/** One capture, as the append route takes it. */
export interface Capture {
  title: string
  text: string
  url: string
  /** When it was captured, with this device's offset (the stamp's time zone). */
  time: string
}

/** The page the share target opens. */
export const SHARE_PATH = '/share'
/** The inbox note when the setting is empty. */
export const DEFAULT_INBOX = 'Inbox.md'
const QUEUE_KEY = 'dendronotes.captures'
/** Bounds what waits in the browser. */
const MAX_QUEUED = 100

/** What another app shared (the query of /share), or null when there is nothing. */
export function readShare(pathname: string, search: string, now = new Date()): Capture | null {
  if (pathname !== SHARE_PATH) return null
  const q = new URLSearchParams(search)
  const pick = (k: string) => (q.get(k) ?? '').trim()
  const c = { title: pick('title'), text: pick('text'), url: pick('url'), time: localTime(now) }
  return c.title || c.text || c.url ? c : null
}

/** A time in RFC 3339 with this device's offset, e.g. 2026-12-03T14:05:00+01:00. */
export function localTime(d: Date): string {
  const p = (n: number) => String(Math.abs(n)).padStart(2, '0')
  const off = -d.getTimezoneOffset()
  const zone = `${off < 0 ? '-' : '+'}${p(Math.trunc(off / 60))}:${p(off % 60)}`
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${zone}`
}

/** The inbox note of the setting as a soma path ("Inbox.md" when empty), or null when it is no valid path. */
export function inboxPath(raw: string): string | null {
  const parts = raw
    .normalize('NFC')
    .trim()
    .split('/')
    .filter((s) => s !== '')
  if (parts.length === 0) return DEFAULT_INBOX
  parts[parts.length - 1] = withNoteExtension(parts[parts.length - 1]!)
  return parts.some((s) => nameProblem(s) !== null) ? null : parts.join('/')
}

/** A capture waiting for the connection, for one account. */
export interface Queued {
  user: number
  soma: string
  path: string
  capture: Capture
}

function isQueued(v: unknown): v is Queued {
  const q = v as Queued
  return (
    typeof q === 'object' &&
    q !== null &&
    typeof q.user === 'number' &&
    typeof q.soma === 'string' &&
    typeof q.path === 'string' &&
    typeof q.capture === 'object' &&
    q.capture !== null &&
    ['title', 'text', 'url', 'time'].every((k) => typeof (q.capture as unknown as Record<string, unknown>)[k] === 'string')
  )
}

/** The captures waiting in this browser. */
export function queued(): Queued[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]')
    return Array.isArray(v) ? v.filter(isQueued) : []
  } catch {
    return []
  }
}

/** Stores the waiting captures (the newest MAX_QUEUED). */
export function setQueued(list: readonly Queued[]): void {
  try {
    if (list.length === 0) localStorage.removeItem(QUEUE_KEY)
    else localStorage.setItem(QUEUE_KEY, JSON.stringify(list.slice(-MAX_QUEUED)))
  } catch {
    // storage disabled: the capture is lost with the page
  }
}
