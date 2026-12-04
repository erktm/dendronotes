// What is kept for reading without a network. The service worker (src/sw.ts)
// and the app share these rules: the worker keeps the account, the soma
// list, trees and attachments as they pass by; the app keeps the text of the
// notes it opens. Everything lives in one cache that belongs to one account:
// it is emptied when the account signs out, its session ends or another
// account signs in. This module imports nothing, so the worker stays small.

/** The data of the signed-in account (notes, trees, attachments). */
export const DATA_CACHE = 'dendronotes-data'
/** The app itself; one per build, the name ends with the build's hash. */
export const SHELL_PREFIX = 'dendronotes-shell-'
/** Set on answers the worker gives from its cache because the network failed. */
export const OFFLINE_HEADER = 'X-Dendronotes-Offline'
/** When an answer was kept (ISO time). */
export const KEPT_HEADER = 'X-Dendronotes-Kept'
const SIZE_HEADER = 'X-Dendronotes-Size'
/** Which account the kept data belongs to. */
const OWNER_KEY = '/__dendronotes/owner'

/** The notes kept, the most recently opened ones. */
export const MAX_NOTES = 200
/** Attachments larger than this are not kept. */
export const MAX_FILE_BYTES = 10 << 20
/** All attachments together; the least recently used go first. */
export const MAX_FILES_BYTES = 100 << 20

export type Kind = 'me' | 'somas' | 'tree' | 'note' | 'file'

const SOMA_PATH = /^\/api\/somas\/([^/]+)\/(tree|notes|files|drawings)(\/.+)?$/

/** What a GET of the API path is, for keeping; null: never kept. */
export function classify(pathname: string): Kind | null {
  if (pathname === '/api/auth/me') return 'me'
  if (pathname === '/api/somas') return 'somas'
  const m = SOMA_PATH.exec(pathname)
  if (!m) return null
  if (m[2] === 'tree') return m[3] ? null : 'tree'
  if (!m[3]) return null
  return m[2] === 'notes' ? 'note' : 'file'
}

/** The key a note is kept under: the URL that reads it. */
export function noteKey(soma: string, path: string): string {
  return `/api/somas/${encodeURIComponent(soma)}/notes/${path.split('/').map(encodeURIComponent).join('/')}`
}

/** The cache key of a request's URL (or of a key): its path and query on this origin. */
export function keyOf(url: string): string {
  if (url.startsWith('/')) return url
  const u = new URL(url)
  return u.pathname + u.search
}

function kindOfKey(key: string): Kind | null {
  return classify(keyOf(key).split('?')[0]!)
}

/**
 * Keeps an answer. It replaces an earlier one and counts as used last.
 * Attachments over MAX_FILE_BYTES are not kept.
 */
export async function keep(cache: Cache, key: string, res: Response): Promise<void> {
  const body = await res.blob()
  if (kindOfKey(key) === 'file' && body.size > MAX_FILE_BYTES) {
    await cache.delete(key)
    return
  }
  const headers = new Headers(res.headers)
  headers.set(SIZE_HEADER, String(body.size))
  headers.set(KEPT_HEADER, new Date().toISOString())
  // Deleting first puts it at the end of the cache's order (least recently used first).
  await cache.delete(key)
  await cache.put(key, new Response(body, { status: res.status, statusText: res.statusText, headers }))
}

/** Drops the least recently used notes and attachments beyond the limits. */
export async function trim(cache: Cache): Promise<void> {
  const keys = (await cache.keys()).map((r) => keyOf(r.url))
  const notes = keys.filter((k) => kindOfKey(k) === 'note')
  for (const k of notes.slice(0, Math.max(0, notes.length - MAX_NOTES))) await cache.delete(k)
  const files = keys.filter((k) => kindOfKey(k) === 'file')
  const sizes: number[] = []
  for (const k of files) sizes.push(Number((await cache.match(k))?.headers.get(SIZE_HEADER)) || 0)
  let total = sizes.reduce((a, b) => a + b, 0)
  for (let i = 0; i < files.length && total > MAX_FILES_BYTES; i++) {
    await cache.delete(files[i]!)
    total -= sizes[i]!
  }
}

/** Forgets everything of somas the account can no longer open. */
export async function keepOnlySomas(cache: Cache, ids: ReadonlySet<string>): Promise<void> {
  for (const r of await cache.keys()) {
    const m = SOMA_PATH.exec(keyOf(r.url).split('?')[0]!)
    if (m && !ids.has(decodeURIComponent(m[1]!))) await cache.delete(r)
  }
}

/** Removes everything kept for the account (signing out). */
export async function wipe(): Promise<void> {
  if (typeof caches !== 'undefined') await caches.delete(DATA_CACHE)
}

/**
 * Makes the kept data the account's: anything kept for another account is
 * removed first. Returns the cache to keep into.
 */
export async function claim(userId: number): Promise<Cache> {
  let cache = await caches.open(DATA_CACHE)
  const owner = await (await cache.match(OWNER_KEY))?.text()
  if (owner !== String(userId)) {
    if (owner !== undefined || (await cache.keys()).length > 0) {
      await caches.delete(DATA_CACHE)
      cache = await caches.open(DATA_CACHE)
    }
    await cache.put(OWNER_KEY, new Response(String(userId)))
  }
  return cache
}

/** The cache of the account that kept data last, or null when nothing is kept. */
export async function ownedCache(): Promise<Cache | null> {
  if (typeof caches === 'undefined' || !(await caches.has(DATA_CACHE))) return null
  const cache = await caches.open(DATA_CACHE)
  return (await cache.match(OWNER_KEY)) ? cache : null
}
