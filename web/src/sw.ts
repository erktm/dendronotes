// The service worker: dendronotes opens and shows what was read lately
// without a network. It is built on its own (vite.config.ts) into /sw.js,
// with the list of the build's files in __SHELL__.
//
// - The app (index.html and every file of the build) is kept when the worker
//   is installed; pages are asked for on the network first.
// - The account, the soma list, trees, notes and attachments are always asked
//   for on the network; what comes back is kept (lib/offline/cache.ts) and
//   only answered from there when the network fails.
// - Signing out, a session that ended and another account signing in empty
//   the kept data. Nothing is fetched from anywhere but this server.

import { classify, claim, keep, keepOnlySomas, keyOf, ownedCache, trim, wipe, OFFLINE_HEADER, SHELL_PREFIX, type Kind } from './lib/offline/cache'

declare const __SHELL__: string[]
declare const __BUILD__: string

// The worker's own types (the app is type-checked with the DOM library).
interface ExtendableEvent extends Event {
  waitUntil(p: Promise<unknown>): void
}
interface FetchEvent extends ExtendableEvent {
  readonly request: Request
  respondWith(r: Response | Promise<Response>): void
}
interface WorkerScope {
  readonly location: Location
  readonly clients: { claim(): Promise<void> }
  skipWaiting(): Promise<void>
  addEventListener(type: 'install' | 'activate', fn: (e: ExtendableEvent) => void): void
  addEventListener(type: 'fetch', fn: (e: FetchEvent) => void): void
}

const worker = self as unknown as WorkerScope
const SHELL = SHELL_PREFIX + __BUILD__
/** The page every app URL answers with (index.html). */
const PAGE = '/'

worker.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL)
      // Files of the build carry their content's hash in the name: kept ones
      // of an earlier build are copied, only new ones are downloaded.
      await Promise.all(
        __SHELL__.map(async (f) => {
          const url = `/${f}`
          const old = await caches.match(url)
          if (old) await cache.put(url, old)
          else await cache.add(url)
        }),
      )
      const page = await fetch(PAGE, { cache: 'reload' })
      if (!page.ok) throw new Error(`index: ${page.status}`)
      await cache.put(PAGE, page)
      await worker.skipWaiting()
    })(),
  )
})

worker.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith(SHELL_PREFIX) && name !== SHELL) await caches.delete(name)
      }
      await worker.clients.claim()
    })(),
  )
})

worker.addEventListener('fetch', (e) => {
  const req = e.request
  const url = new URL(req.url)
  if (url.origin !== worker.location.origin) return
  if (req.method !== 'GET') {
    if (req.method === 'POST' && url.pathname === '/api/auth/logout') e.waitUntil(wipe())
    return
  }
  if (req.mode === 'navigate') {
    // Sign-in redirects, downloads and the like go to the server as they are.
    if (!url.pathname.startsWith('/api/')) e.respondWith(page(e))
    return
  }
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(asset(e))
    return
  }
  if (url.pathname === '/favicon.svg' || url.pathname === '/manifest.webmanifest') {
    e.respondWith(networkFirst(e, req, SHELL))
    return
  }
  const kind = classify(url.pathname)
  if (kind) e.respondWith(data(e, kind))
})

/** An app URL: the server's page, or the kept one without a network. */
async function page(e: FetchEvent): Promise<Response> {
  try {
    const res = await fetch(e.request)
    if (res.ok && (res.headers.get('Content-Type') ?? '').startsWith('text/html')) {
      const copy = res.clone()
      e.waitUntil(caches.open(SHELL).then((c) => c.put(PAGE, copy)))
    }
    return res
  } catch (err) {
    const kept = await caches.match(PAGE, { cacheName: SHELL })
    if (kept) return kept
    throw err
  }
}

/** A file of the build: never changes under its name. */
async function asset(e: FetchEvent): Promise<Response> {
  const kept = await caches.match(e.request)
  if (kept) return kept
  const res = await fetch(e.request)
  if (res.ok) {
    const copy = res.clone()
    e.waitUntil(caches.open(SHELL).then((c) => c.put(e.request, copy)))
  }
  return res
}

async function networkFirst(e: FetchEvent, req: Request, cacheName: string): Promise<Response> {
  try {
    const res = await fetch(req)
    if (res.ok) {
      const copy = res.clone()
      e.waitUntil(caches.open(cacheName).then((c) => c.put(req, copy)))
    }
    return res
  } catch (err) {
    const kept = await caches.match(req, { cacheName })
    if (kept) return kept
    throw err
  }
}

/** Data of the account: from the server, kept for later; kept only without a network. */
async function data(e: FetchEvent, kind: Kind): Promise<Response> {
  const key = keyOf(e.request.url)
  let res: Response
  try {
    res = await fetch(e.request)
  } catch (err) {
    const kept = await (await ownedCache())?.match(key, { ignoreVary: true })
    if (!kept) throw err
    const headers = new Headers(kept.headers)
    headers.set(OFFLINE_HEADER, '1')
    return new Response(kept.body, { status: kept.status, statusText: kept.statusText, headers })
  }
  e.waitUntil(remember(key, kind, res.clone()).catch(() => {}))
  return res
}

async function remember(key: string, kind: Kind, res: Response): Promise<void> {
  if (res.status === 401) {
    await wipe() // signed out or the session ended
    return
  }
  if (kind === 'me') {
    if (!res.ok) return
    const me = (await res.clone().json()) as { user?: { id?: unknown } }
    if (typeof me.user?.id !== 'number') return
    await keep(await claim(me.user.id), key, res)
    return
  }
  const cache = await ownedCache()
  if (!cache) return // the account is not known yet
  if (res.status === 403 || res.status === 404 || res.status === 410) {
    await cache.delete(key) // gone, or no longer allowed
    return
  }
  if (res.status !== 200 || res.redirected || res.type !== 'basic') return
  if (kind === 'somas') {
    const body = (await res.clone().json()) as { somas?: { id: string }[] }
    await keepOnlySomas(cache, new Set((body.somas ?? []).map((s) => s.id)))
  }
  await keep(cache, key, res)
  if (kind === 'note' || kind === 'file') await trim(cache)
}
