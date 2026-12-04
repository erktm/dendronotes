// The app's side of offline reading: it registers the service worker, keeps
// the text of the notes it opens and reads them back without a network. The
// rules (what, how much, whose) are in ./cache.ts.

import { claim, keep, KEPT_HEADER, noteKey, ownedCache, trim, wipe } from './cache'

/** A note as kept on this device. */
export interface KeptNote {
  content: string
  readOnly: boolean
  /** When it was kept. */
  at: Date
}

let account: number | null = null

const supported = () => typeof window !== 'undefined' && window.isSecureContext && typeof caches !== 'undefined'

/**
 * The account signed in: data kept for anyone else goes, and the service
 * worker is installed (in built apps only; the dev server has none).
 */
export async function start(userId: number): Promise<void> {
  account = userId
  if (!supported()) return
  try {
    await claim(userId)
  } catch {
    // Storage refused (private mode, full disk): nothing is kept.
  }
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {})
  }
}

/** Signed out or the session ended: everything kept goes. */
export async function forget(): Promise<void> {
  account = null
  if (!supported()) return
  try {
    await wipe()
  } catch {
    // nothing kept
  }
}

/** Keeps the text of a note for reading it without a network. */
export async function keepNote(soma: string, path: string, content: string, readOnly: boolean): Promise<void> {
  const owner = account
  if (owner === null || !soma || !supported()) return
  try {
    const cache = await claim(owner)
    if (account !== owner) return // signed out meanwhile
    const note = { path, content, etag: '', size: new Blob([content]).size, mtime: Date.now(), readOnly }
    await keep(cache, noteKey(soma, path), new Response(JSON.stringify(note), { headers: { 'Content-Type': 'application/json' } }))
    await trim(cache)
  } catch {
    // not kept
  }
}

/** The kept text of a note, or null. */
export async function keptNote(soma: string, path: string): Promise<KeptNote | null> {
  if (!supported()) return null
  try {
    const res = await (await ownedCache())?.match(noteKey(soma, path), { ignoreVary: true })
    if (!res) return null
    const note = (await res.json()) as { content?: unknown; readOnly?: unknown }
    if (typeof note.content !== 'string') return null
    const at = new Date(res.headers.get(KEPT_HEADER) ?? '')
    return { content: note.content, readOnly: note.readOnly === true, at: Number.isNaN(at.getTime()) ? new Date() : at }
  } catch {
    return null
  }
}
