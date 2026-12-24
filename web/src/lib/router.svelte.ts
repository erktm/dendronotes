import { encodePath } from './paths'

// URLs:
//   /                      the last soma (chosen by the app)
//   /s/<soma>              a soma without an open note
//   /s/<soma>/n/<path>     a note
//   /s/<soma>/graph        the graph
//   /s/<soma>/calendar     the calendar of due tasks
//   /s/<soma>/tasks        the tasks of all notes
//   /s/<soma>/l/<id>       an internal link: opens the entry wherever it is now
//   /admin, /admin/<tab>   the admin area
//   /tutorials, /tutorials/<topic>  the tutorials
// The server answers every such URL with index.html, so links and reloads work.

export type View = 'soma' | 'tasks' | 'graph' | 'calendar' | 'admin' | 'tutorials'

export interface Route {
  soma: string | null
  notePath: string | null
  view: View
  adminTab: string
  /** An internal link to follow (/s/<soma>/l/<id>). */
  link?: string
  /** The open tutorial (/tutorials/<topic>). */
  topic?: string
}

const SOMA = /^\/s\/([a-z0-9]{1,40})(?:\/(n\/.+|graph|calendar|tasks|l\/[a-z0-9]{1,40}))?\/?$/

export function parse(pathname: string): Route {
  if (pathname === '/tutorials' || pathname.startsWith('/tutorials/')) {
    return { soma: null, notePath: null, view: 'tutorials', adminTab: '', topic: pathname.slice('/tutorials/'.length) }
  }
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return { soma: null, notePath: null, view: 'admin', adminTab: pathname.slice('/admin/'.length) || 'users' }
  }
  const m = SOMA.exec(pathname)
  if (!m) return { soma: null, notePath: null, view: 'soma', adminTab: '' }
  const soma = m[1]!
  const rest = m[2]
  if (rest === 'graph' || rest === 'calendar' || rest === 'tasks') return { soma, notePath: null, view: rest, adminTab: '' }
  if (rest?.startsWith('l/')) return { soma, notePath: null, view: 'soma', adminTab: '', link: rest.slice(2) }
  if (rest?.startsWith('n/')) {
    try {
      const p = rest.slice(2).split('/').map(decodeURIComponent).join('/')
      return { soma, notePath: p || null, view: 'soma', adminTab: '' }
    } catch {
      return { soma, notePath: null, view: 'soma', adminTab: '' }
    }
  }
  return { soma, notePath: null, view: 'soma', adminTab: '' }
}

/** The URL of a note in a soma. */
export function noteURL(soma: string, path: string): string {
  return `/s/${soma}/n/${encodePath(path)}`
}

function format(r: Route): string {
  if (r.view === 'admin') return r.adminTab && r.adminTab !== 'users' ? `/admin/${r.adminTab}` : '/admin'
  if (r.view === 'tutorials') return r.topic ? `/tutorials/${r.topic}` : '/tutorials'
  if (!r.soma) return '/'
  if (r.view !== 'soma') return `/s/${r.soma}/${r.view}`
  if (r.link) return `/s/${r.soma}/l/${r.link}`
  return r.notePath ? noteURL(r.soma, r.notePath) : `/s/${r.soma}`
}

// The browser keeps the walk through the app as its history; what it doesn't
// tell is where in it we are. Every entry carries its number, and the tab
// remembers the addresses by number (also over a reload).
const TRAIL_KEY = 'dendronotes.trail'

const numberOf = (state: unknown): number => {
  const n = (state as { stop?: unknown } | null)?.stop
  return typeof n === 'number' && n >= 0 ? n : 0
}

function storedTrail(at: number): string[] {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(TRAIL_KEY) ?? '[]')
    if (Array.isArray(v) && v.every((x) => typeof x === 'string') && v[at] === location.pathname) return v as string[]
  } catch {
    // private mode, or something else stored there
  }
  return [...Array<string>(at).fill(''), location.pathname]
}

/**
 * What lies over the open view on a phone: the files and places, the column
 * beside it, the comments or headings of the note, or one of its drawings.
 * It is a stop of the browser's history, so "back" puts it away instead of
 * leaving the note.
 */
const COVERS = ['places', 'left', 'right', 'comments', 'details', 'drawing'] as const
export type Cover = '' | (typeof COVERS)[number]

const coverOf = (state: unknown): Cover => {
  const c = (state as { cover?: unknown } | null)?.cover
  return COVERS.find((known) => known === c) ?? ''
}

class Router {
  soma = $state<string | null>(null)
  notePath = $state<string | null>(null)
  view = $state<View>('soma')
  adminTab = $state('users')
  /** An internal link the app follows, then replaces with the entry's URL. */
  link = $state<string | null>(null)
  /** The open tutorial. */
  topic = $state('')

  /** The graph view is open (instead of a note). */
  graph = $derived(this.view === 'graph')

  /** The number of the open stop on the way walked so far. */
  at = $state(numberOf(history.state))
  /** The addresses of all stops, also the ones ahead after going back ('' when unknown). */
  trail = $state.raw<string[]>(storedTrail(numberOf(history.state)))
  canBack = $derived(this.at > 0)
  canForward = $derived(this.at < this.trail.length - 1)

  cover = $state<Cover>(coverOf(history.state))
  /** The browser is on its way back from the cover; what comes next waits for it. */
  private leaving = false
  private waiting: (() => void)[] = []

  constructor() {
    this.apply(parse(location.pathname))
    window.addEventListener('popstate', (e) => {
      const next = this.waiting
      const at = this.at
      this.leaving = false
      this.waiting = []
      this.cover = coverOf(e.state)
      this.at = numberOf(e.state)
      if (next.length) {
        for (const run of next) this.settled(run)
        return
      }
      // Below a cover the address may have changed meanwhile (a renamed note).
      const known = this.trail[this.at]
      if (at === this.at && known && known !== location.pathname) history.replaceState(e.state, '', known)
      if (this.trail[this.at] !== location.pathname) this.remember(location.pathname, this.trail.slice(0, this.at))
      this.apply(parse(location.pathname))
    })
  }

  /** Puts an address at the open stop; before are the stops that led there. */
  private remember(url: string, before: readonly string[], after: readonly string[] = []): void {
    const trail = [...before, url, ...after]
    this.trail = trail
    try {
      sessionStorage.setItem(TRAIL_KEY, JSON.stringify(trail))
    } catch {
      // not kept over a reload
    }
  }

  /** Goes to a stop of the trail (its number). */
  walk(stop: number): void {
    if (stop !== this.at && stop >= 0 && stop < this.trail.length) history.go(stop - this.at)
  }

  private apply(r: Route): void {
    this.soma = r.soma
    this.notePath = r.notePath
    this.view = r.view
    this.adminTab = r.adminTab || 'users'
    this.link = r.link ?? null
    this.topic = r.topic ?? ''
  }

  private push(r: Route, replace: boolean): void {
    this.settled(() => this.record(format(r), replace))
    this.apply(r)
  }

  /** Runs now, or once the browser is back from a cover. */
  private settled(run: () => void): void {
    if (this.leaving) this.waiting.push(run)
    else run()
  }

  private record(url: string, replace: boolean): void {
    if (url === location.pathname) {
      if (!replace) this.setCover('')
    } else if (replace) {
      history.replaceState(this.cover ? { stop: this.at, cover: this.cover } : { stop: this.at }, '', url)
      this.remember(url, this.trail.slice(0, this.at), this.trail.slice(this.at + 1))
    } else {
      const before = this.trail.slice(0, this.at + 1)
      this.at++
      // What is opened from a cover takes its place.
      if (this.cover) history.replaceState({ stop: this.at }, '', url)
      else history.pushState({ stop: this.at }, '', url)
      this.cover = ''
      this.remember(url, before)
    }
  }

  /** Puts something over the open view, or ('') takes it away again. */
  setCover(cover: Cover): void {
    if (cover === this.cover) return
    if (!cover) {
      this.cover = ''
      this.settled(() => {
        this.leaving = true
        history.back()
      })
      return
    }
    const over = this.cover !== ''
    this.cover = cover
    this.settled(() => {
      const state = { stop: this.at, cover }
      if (over) history.replaceState(state, '', location.pathname)
      else history.pushState(state, '', location.pathname)
      this.cover = cover
    })
  }

  /** Opens a note (or none) in the current soma. */
  go(path: string | null, replace = false): void {
    this.push({ soma: this.soma, notePath: path, view: 'soma', adminTab: '' }, replace)
  }

  /** Opens a note in any soma. */
  goNote(soma: string, path: string, replace = false): void {
    this.push({ soma, notePath: path, view: 'soma', adminTab: '' }, replace)
  }

  /** Switches to another soma (without a note). */
  goSoma(soma: string, replace = false): void {
    this.push({ soma, notePath: null, view: 'soma', adminTab: '' }, replace)
  }

  goGraph(): void {
    this.push({ soma: this.soma, notePath: null, view: 'graph', adminTab: '' }, false)
  }

  goTasks(): void {
    this.push({ soma: this.soma, notePath: null, view: 'tasks', adminTab: '' }, false)
  }

  goCalendar(): void {
    this.push({ soma: this.soma, notePath: null, view: 'calendar', adminTab: '' }, false)
  }

  /** Opens the tutorials (a topic, or the first one). */
  goTutorials(topic = ''): void {
    this.push({ soma: this.soma, notePath: null, view: 'tutorials', adminTab: '', topic }, false)
  }

  goAdmin(tab = 'users'): void {
    this.push({ soma: this.soma, notePath: null, view: 'admin', adminTab: tab }, false)
  }
}

export const router = new Router()
