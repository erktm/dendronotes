import type { ProfilePage } from '../profilePages'
import { SvelteSet } from 'svelte/reactivity'
import { ApiError, onUnauthorized } from '../api/client'
import * as api from '../api/soma'
import type { Change, Entry, Me, Membership, User } from '../api/soma'
import { currentSoma, setSoma } from '../api/base'
import { errorMessage } from '../errors'
import {
  ancestors,
  basename,
  dirname,
  displayName,
  extname,
  isInside,
  isNote,
  join,
  nameProblem,
  withNoteExtension,
} from '../paths'
import { router } from '../router.svelte'
import { strings } from '../strings'
import { newNotePath, normalizePath, resolveFile, resolveSynapse } from '../synapses'
import { type Orders, SORT_MODES, type SortMode, type TreeNode, buildTree, outermost, reorder, visiblePaths } from '../tree'
import { readDropped } from '../dropped'
import { isDrawingPath, withDrawingExtension } from '../drawing/paths'
import * as drawingsApi from '../api/drawings'
import * as linksApi from '../api/links'
import { DEFAULT_SETTINGS, getSettings, type SomaSettings } from '../api/settings'
import { adjacentDaily, dailyContext, dailyDate, dailyPath, dailyProblem, templatesOf } from '../daily'
import { fillTemplate, startOfDay } from '../dates'
import { NoteSession } from './note.svelte'
import { layout } from './layout.svelte'
import { live, type CollabEventName } from './live.svelte'
import type { CollabEvent, NoticeEvent, PresenceEvent, SavedEvent } from '../api/collab'
import { settings } from './settings.svelte'
import { capabilities, type Capability } from '../roles'
import { connectivity } from './connectivity.svelte'
import * as offline from '../offline/store'
import { inboxPath, queued, setQueued, type Capture } from '../capture'

type AuthState = 'checking' | 'anonymous' | 'authenticated'

/** An inline input in the file tree. */
export type NewEntryKind = 'new-note' | 'new-folder' | 'new-drawing'
export type TreeEdit = { kind: NewEntryKind; parent: string; template?: string } | { kind: 'rename'; path: string }

/** What a tree input creates, for its edit kind. */
export function entryKind(kind: NewEntryKind): 'note' | 'folder' | 'drawing' {
  return kind === 'new-folder' ? 'folder' : kind === 'new-drawing' ? 'drawing' : 'note'
}

export interface Toast {
  id: number
  text: string
  kind: 'error' | 'info'
}

export interface PromptRequest {
  title: string
  text?: string
  label: string
  value: string
  placeholder?: string
  confirmLabel: string
  resolve: (value: string | null) => void
}

export interface ConfirmRequest {
  title: string
  message: string
  confirmLabel: string
  danger?: boolean
  resolve: (ok: boolean) => void
}

const EXPANDED_KEY = 'dendronotes.expanded'
const LAST_SOMA_KEY = 'dendronotes.lastSoma'
const SETTINGS_KEY = 'dendronotes.somaSettings'
const SORT_KEY = 'dendronotes.sort'

/** Open folders are remembered per soma. */
function loadExpanded(soma: string): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(`${EXPANDED_KEY}.${soma}`) ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function storage(key: string, value?: string): string | null {
  try {
    if (value !== undefined) localStorage.setItem(key, value)
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

/**
 * The settings of a soma as they were here last, until the server has
 * answered: what is switched off does not show up for a moment.
 */
function rememberedSettings(id: string): SomaSettings {
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(storage(`${SETTINGS_KEY}.${id}`) ?? '{}') as Partial<SomaSettings>) }
  } catch {
    return DEFAULT_SETTINGS
  }
}

/** Most files one drop from the computer uploads. */
const MAX_DROP_FILES = 1000
/** Milliseconds the open note stays while the next one loads. */
const PATIENCE = 500

class App {
  auth = $state<AuthState>('checking')
  /** Why the first check could not tell whether someone is signed in (the sign-in page says so). */
  startError = $state.raw<unknown>(null)
  mode = $state<'local' | 'proxy'>('local')
  user = $state.raw<User | null>(null)
  logoutUrl = $state('')
  /** E-mail is configured on the server (the profile offers its settings). */
  mailEnabled = $state(false)
  isAdmin = $derived(this.user?.role === 'admin')
  /** The version of dendronotes (the about line at the bottom). */
  version = $state('')

  /** The server offers the tutorials (the admins may switch them off). */
  tutorials = $state(true)

  /** The somas the account can open, and the one that is open. */
  somas = $state.raw<Membership[]>([])
  somasLoaded = $state(false)
  somaId = $state('')
  soma = $derived(this.somas.find((s) => s.id === this.somaId) ?? null)
  /** What the account may do in the open soma (lib/roles.ts). */
  can = $derived(capabilities(this.soma?.role))
  /** The account may change notes in the open soma (NoteHost). */
  canEdit = $derived(this.can.write)

  entries = $state.raw<Entry[]>([])
  /** The orders made by hand, the same for everyone with access. */
  orders = $state.raw<Orders>({})
  /** How this person sorts the tree of the open soma (kept in the browser). */
  sortMode = $state<SortMode>('name')
  tree = $derived(buildTree(this.entries, this.orders, this.sortMode))
  /** Entries picked with ⌘/Ctrl- or Shift-click, to move or delete together. */
  selected = new SvelteSet<string>()
  private selectAnchor: string | null = null
  treeLoaded = $state(false)
  expanded = new SvelteSet<string>()
  edit = $state<TreeEdit | null>(null)

  /** Paths of all notes in the soma (for synapses and the quick switcher). */
  notePaths = $derived(this.entries.filter((e) => e.type === 'file' && isNote(e.path)).map((e) => e.path))
  /** Paths of all files (for attachments). */
  filePaths = $derived(this.entries.filter((e) => e.type === 'file').map((e) => e.path))

  /** The soma's settings for templates and daily notes (the same for everyone). */
  somaSettings = $state.raw<SomaSettings>(DEFAULT_SETTINGS)
  /** They are the server's, not what this browser remembers of them. */
  settingsLoaded = $state(false)
  /** Settled once the settings of the open soma are here. */
  private settingsLoad: Promise<void> = Promise.resolve()
  /** The notes offered as templates for new notes. */
  templates = $derived(templatesOf(this.somaSettings, this.notePaths))

  note = $state.raw<NoteSession | null>(null)
  /** The note that opens next: until its text is there, the open one stays. */
  opening = $state.raw<NoteSession | null>(null)
  /** Done once the note named by the URL is the open one. */
  private arrival: Promise<void> = Promise.resolve()
  /** The note opened last (the center of the local graph). */
  lastNotePath = $state<string | null>(null)
  /** A note that should get the cursor when it opens. */
  private focusNext: string | null = null

  /** What the files and places show: the files, or the search in all notes. */
  sidebarView = $state<'files' | 'search'>('files')
  searchQuery = $state('')
  /** Bumped to move the focus into the search field. */
  searchFocus = $state(0)

  switcherOpen = $state(false)
  settingsOpen = $state(false)
  /** The settings open at those of the soma. */
  settingsAtSoma = $state(false)
  /** The page of the profile that is open. */
  profilePage = $state<ProfilePage | null>(null)
  shareOpen = $state(false)
  trashOpen = $state(false)
  /** What stands beside the note instead of the notes it leads to. */
  private beside = $state<'comments' | 'details' | null>(null)
  /** Comments or headings, whichever is shown with the open note. */
  get panel(): 'comments' | 'details' | null {
    return layout.phone ? layout.sheet : this.beside
  }
  /** Shows the comments or the headings beside the note (on a phone on a sheet over it) or puts them away. */
  togglePanel(what: 'comments' | 'details', on: boolean): void {
    if (!layout.phone) this.beside = on ? what : null
    else if (on) router.setCover(what)
    else layout.opened()
  }
  private looking = $state.raw<{ path: string; from: string; covers: boolean } | null>(null)
  /** The drawing of the open note that is shown large over everything (null: none). */
  get large(): string | null {
    const l = this.looking
    return l && l.from === this.note?.path && (!l.covers || router.cover === 'drawing') ? l.path : null
  }
  /** Shows a drawing of the open note large. On a phone "back" closes it. */
  showLarge(path: string): void {
    if (!path || !this.note) return
    this.looking = { path, from: this.note.path, covers: layout.phone }
    if (layout.phone) router.setCover('drawing')
  }
  hideLarge(): void {
    this.looking = null
    if (router.cover === 'drawing') router.setCover('')
  }
  showComments(): void {
    this.togglePanel('comments', true)
  }
  /** The history of the open note is shown. */
  historyOpen = $state(false)
  /** A heading the open view should scroll to (set by the list of headings). */
  scrollRequest = $state.raw<{ line: number; slug: string } | null>(null)

  toasts = $state<Toast[]>([])
  confirmRequest = $state.raw<ConfirmRequest | null>(null)
  promptRequest = $state.raw<PromptRequest | null>(null)
  private toastId = 0
  private refreshTimer: ReturnType<typeof setTimeout> | undefined

  /** Shared from another app (the share target), added once signed in. */
  pendingShare: Capture | null = null
  private flushing = false

  constructor() {
    onUnauthorized(() => this.sessionEnded())
    if (typeof window !== 'undefined') window.addEventListener('online', () => void this.flushCaptures())
  }

  // --- Authentication ---------------------------------------------------

  async init(): Promise<void> {
    try {
      this.signedIn(await api.me())
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        this.mode = err.body.mode === 'proxy' ? 'proxy' : 'local'
      } else {
        this.startError = err
      }
      this.auth = 'anonymous'
    }
  }

  /**
   * Signs in with a password. With two-factor sign-in nobody is signed in
   * yet: the answer is the challenge for loginCode.
   */
  async login(username: string, password: string): Promise<string | null> {
    const r = await api.login(username, password)
    if ('challenge' in r) return r.challenge
    this.signedIn(r)
    return null
  }

  /** Finishes a two-factor sign-in with a code of the app or a recovery code. */
  async loginCode(challenge: string, code: string): Promise<void> {
    this.signedIn(await api.loginCode(challenge, code))
  }

  /** Signs in with a confirmed sign-up (the confirmation page). */
  async confirmSignup(token: string): Promise<void> {
    this.signedIn(await api.confirmSignup(token))
  }

  async logout(): Promise<void> {
    await this.note?.flush()
    // Captures still waiting are sent now or not at all.
    await this.flushCaptures()
    const me = this.user?.id
    setQueued(queued().filter((q) => q.user !== me))
    let logoutUrl = this.logoutUrl
    try {
      logoutUrl = (await api.logout()).logoutUrl || logoutUrl
    } catch {
      // Logging out locally is what matters.
    }
    this.stopKeeping()
    await offline.forget()
    live.stop()
    this.stopOpening()
    this.closeNote()
    this.entries = []
    this.treeLoaded = false
    this.somas = []
    this.somasLoaded = false
    this.somaId = ''
    setSoma('')
    this.user = null
    this.auth = 'anonymous'
    // Sign out at the proxy or the OpenID Connect provider too.
    if (logoutUrl) window.location.assign(logoutUrl)
  }

  persistExpanded(): void {
    if (this.somaId) storage(`${EXPANDED_KEY}.${this.somaId}`, JSON.stringify([...this.expanded]))
  }

  private signedIn(me: Me): void {
    this.user = me.user
    this.mode = me.mode
    this.logoutUrl = me.logoutUrl ?? ''
    this.mailEnabled = me.mail ?? false
    this.version = me.version ?? ''
    this.tutorials = me.tutorials ?? true
    this.auth = 'authenticated'
    // What was kept on this device for another account goes now.
    void offline.start(me.user.id)
    void this.loadSomas()
  }

  /** Updates the signed-in account after a profile change. */
  setUser(u: User): void {
    this.user = u
  }

  // --- Somas -------------------------------------------------------------

  /** Loads the account's somas; without a soma in the URL, opens the last one. */
  async loadSomas(): Promise<void> {
    try {
      this.somas = await api.listSomas()
      this.somasLoaded = true
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) this.toast(errorMessage(err))
      return
    }
    void this.captureShared()
    void this.flushCaptures()
    const wanted = router.soma
    if (wanted && this.somas.some((s) => s.id === wanted)) return // the shell opens it
    if (router.view === 'admin' || router.view === 'tutorials') return
    if (wanted) this.toast(strings.somas.notFound)
    router.goSoma(this.preferredSoma(), true)
  }

  /** The soma used last on this device, or else the first one; '' without somas. */
  preferredSoma(): string {
    const last = storage(LAST_SOMA_KEY)
    return (this.somas.find((s) => s.id === last) ?? this.somas[0])?.id ?? ''
  }

  // --- Quick capture ----------------------------------------------------------

  /** Where captures go: the soma of the setting (or the one used last) and its inbox note. */
  inbox(): { soma: Membership; path: string } | null | 'invalid' {
    const soma = this.somas.find((s) => s.id === settings.inboxSoma) ?? this.somas.find((s) => s.id === this.preferredSoma())
    if (!soma || !capabilities(soma.role).write) return null
    const path = inboxPath(settings.inboxPath)
    return path ? { soma, path } : 'invalid'
  }

  /** Adds what was shared to the inbox note and opens it. */
  private async captureShared(): Promise<void> {
    const c = this.pendingShare
    this.pendingShare = null
    if (!c || !this.user) return
    const inbox = this.inbox()
    if (inbox === null || inbox === 'invalid') {
      this.toast(inbox === null ? strings.capture.noInbox : strings.capture.invalidInbox)
      return
    }
    const { soma, path } = inbox
    try {
      await api.append(soma.id, path, c)
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) {
        setQueued([...queued().filter((q) => q.user === this.user?.id), { user: this.user.id, soma: soma.id, path, capture: c }])
        this.toast(strings.capture.queued(displayName(path)), 'info')
      } else if (err instanceof ApiError && err.code === 'forbidden') {
        this.toast(strings.capture.notAllowed)
      } else {
        this.toast(errorMessage(err))
      }
      return
    }
    this.toast(strings.capture.added(displayName(path)), 'info')
    router.goNote(soma.id, path, true)
  }

  /**
   * Sends the captures made offline. Only the signed-in account's are kept
   * waiting; those of another account on this device are dropped.
   */
  async flushCaptures(): Promise<void> {
    const me = this.user?.id
    if (me === undefined || this.flushing) return
    const mine = queued().filter((q) => q.user === me)
    if (mine.length === 0) {
      setQueued([])
      return
    }
    this.flushing = true
    const waiting: typeof mine = []
    let sent = 0
    try {
      for (const q of mine) {
        try {
          await api.append(q.soma, q.path, q.capture)
          sent++
        } catch (err) {
          if (err instanceof ApiError && err.status === 0) waiting.push(q)
          else this.toast(`${displayName(q.path)}: ${errorMessage(err)}`)
        }
      }
    } finally {
      this.flushing = false
    }
    setQueued(waiting)
    if (sent) this.toast(strings.capture.sent(sent), 'info')
  }

  /** Opens a soma: its tree and live updates. Called when the URL names another soma. */
  useSoma(id: string): void {
    if (id === this.somaId && currentSoma() === id) return
    this.stopOpening()
    this.show(null)
    live.stop()
    this.somaId = id
    setSoma(id)
    this.entries = []
    this.treeLoaded = false
    this.expanded.clear()
    if (!id) return
    for (const p of loadExpanded(id)) this.expanded.add(p)
    const mode = storage(`${SORT_KEY}.${id}`)
    this.sortMode = SORT_MODES.includes(mode as SortMode) ? (mode as SortMode) : 'name'
    storage(LAST_SOMA_KEY, id)
    this.settingsLoaded = false
    this.somaSettings = rememberedSettings(id)
    void this.refresh()
    this.settingsLoad = this.loadSettings()
    live.start({
      resync: () => {
        void this.refresh()
        void this.loadSettings()
        void this.note?.revalidate()
        void this.flushCaptures()
      },
      change: (c) => this.applyChange(c),
      access: () => void this.refreshSomas(),
      settings: () => void this.loadSettings(),
      server: (offers) => (this.tutorials = offers.tutorials ?? this.tutorials),
      collab: (name, data) => this.collabEvent(name, data),
      refused: () => void this.checkSession(),
    })
  }

  async createSoma(rawName: string): Promise<boolean> {
    const name = rawName.trim()
    if (!name) return false
    try {
      const created = await api.createSoma(name)
      this.somas = await api.listSomas()
      router.goSoma(created.id)
      this.toast(strings.somas.created(created.name), 'info')
      return true
    } catch (err) {
      this.toast(errorMessage(err))
      return false
    }
  }

  async renameSoma(id: string, rawName: string): Promise<boolean> {
    const name = rawName.trim()
    if (!name) return false
    try {
      await api.renameSoma(id, name)
      this.somas = this.somas.map((s) => (s.id === id ? { ...s, name } : s))
      return true
    } catch (err) {
      this.toast(errorMessage(err))
      return false
    }
  }

  /**
   * Re-reads the soma list after changes made elsewhere (sharing, admin area):
   * roles take effect at once, and a soma that is no longer accessible is left.
   */
  async refreshSomas(): Promise<void> {
    const before = this.soma
    try {
      this.somas = await api.listSomas()
    } catch {
      return
    }
    if (!this.somaId || this.somas.some((s) => s.id === this.somaId)) return
    if (before) this.toast(strings.somas.accessEnded(before.name), 'info')
    if (router.view === 'admin' || router.view === 'tutorials') this.useSoma(this.preferredSoma())
    else router.goSoma(this.preferredSoma(), true)
  }

  /** Leaves a soma that is shared with the account. */
  async leaveSoma(id: string): Promise<void> {
    const soma = this.somas.find((s) => s.id === id)
    if (!soma || soma.role === 'owner') return
    const ok = await this.ask({
      title: strings.share.leaveTitle,
      message: strings.share.leaveMessage(soma.name, soma.owner.displayName || soma.owner.username),
      confirmLabel: strings.share.leave,
      danger: true,
    })
    if (!ok) return
    try {
      await api.leaveSoma(id)
    } catch (err) {
      this.toast(errorMessage(err))
      return
    }
    this.shareOpen = false
    this.somas = this.somas.filter((s) => s.id !== id)
    this.toast(strings.share.left(soma.name), 'info')
    if (id === this.somaId) router.goSoma(this.preferredSoma(), true)
  }

  /** For changing actions: false (and a hint) when the role does not allow it. */
  may(what: Capability): boolean {
    if (this.can[what]) return true
    if (this.soma) this.toast(strings.share.notAllowed[what], 'info')
    return false
  }

  async deleteSoma(id: string): Promise<void> {
    const soma = this.somas.find((s) => s.id === id)
    if (!soma) return
    const ok = await this.ask({
      title: strings.somas.deleteTitle,
      message: strings.somas.deleteMessage(soma.name),
      confirmLabel: strings.somas.delete,
      danger: true,
    })
    if (!ok) return
    try {
      await api.deleteSoma(id)
    } catch (err) {
      this.toast(errorMessage(err))
      return
    }
    this.toast(strings.somas.deleted(soma.name), 'info')
    this.somas = await api.listSomas().catch(() => this.somas.filter((s) => s.id !== id))
    const next = this.somas[0]
    if (id === this.somaId) router.goSoma(next?.id ?? '', true)
  }

  private sessionEnded(): void {
    if (this.auth !== 'authenticated') return
    this.stopKeeping()
    void offline.forget()
    live.stop()
    this.stopOpening()
    this.closeNote()
    this.somaId = ''
    setSoma('')
    this.auth = 'anonymous'
    this.toast(strings.auth.sessionEnded, 'info')
  }

  /** The event stream was refused: find out whether we are still signed in. */
  private async checkSession(): Promise<void> {
    try {
      await api.me()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) this.sessionEnded()
      return
    }
    // Still signed in: maybe the soma is no longer shared with us.
    await this.refreshSomas()
  }

  /** Applies a change reported by the server (made here or anywhere else). */
  private applyChange(c: Change): void {
    if (c.tree) {
      clearTimeout(this.refreshTimer)
      this.refreshTimer = setTimeout(() => void this.refresh(), 120)
    }
    const n = this.note
    if (!n) return
    // An open note follows its file through the server (editing together);
    // only a missing note looks again.
    if (c.notes.some((x) => x.path === n.path)) void n.changedOnDisk()
  }

  // --- Tree -------------------------------------------------------------

  async refresh(): Promise<void> {
    try {
      const t = await api.getTree()
      this.entries = t.entries
      this.orders = t.orders
      this.treeLoaded = true
      // Entries gone meanwhile leave the selection.
      if (this.selected.size) {
        const have = new Set(t.entries.map((e) => e.path))
        for (const p of [...this.selected]) if (!have.has(p)) this.selected.delete(p)
      }
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) this.toast(errorMessage(err))
    }
  }

  /** Shows the inline name input for a new note (from a template), folder or drawing in parent. */
  startCreate(kind: NewEntryKind, parent: string, template?: string): void {
    if (!this.may('create')) return
    if (parent) this.expanded.add(parent)
    this.edit = { kind, parent, template }
  }

  /** Loads the soma's settings: templates, daily notes and what it shows. */
  async loadSettings(): Promise<void> {
    const id = this.somaId
    try {
      const s = await getSettings()
      if (this.somaId === id) this.setSettings(s)
    } catch {
      // The defaults (or what was loaded before) stay; the tree reports errors.
    }
  }

  /** Takes the open soma's settings from the server. */
  setSettings(s: SomaSettings): void {
    this.somaSettings = s
    this.settingsLoaded = true
    storage(`${SETTINGS_KEY}.${this.somaId}`, JSON.stringify(s))
  }

  /**
   * Creates a note, folder or drawing in parent and opens it; a note can
   * start from a template (its placeholders filled in).
   */
  async createEntry(kind: 'note' | 'folder' | 'drawing', parent: string, rawName: string, template?: string): Promise<boolean> {
    if (!this.may('create')) return false
    const problem = nameProblem(rawName)
    if (problem) {
      this.toast(problem)
      return false
    }
    let name = rawName.normalize('NFC')
    if (kind === 'note') name = withNoteExtension(name)
    if (kind === 'drawing') name = withDrawingExtension(name)
    let path = join(parent, name)
    try {
      if (kind === 'note' && template) {
        const now = new Date()
        const t = await api.readNote(template)
        await api.createNote(path, fillTemplate(t.content, { title: displayName(path), date: now, now }))
      } else if (kind === 'note') await api.createNote(path)
      else if (kind === 'drawing') path = (await drawingsApi.createDrawing(path, false)).path
      else await api.createFolder(path)
    } catch (err) {
      this.toast(errorMessage(err))
      return false
    }
    if (parent) this.expanded.add(parent)
    await this.refresh()
    if (kind === 'note' || kind === 'drawing') {
      this.focusNext = path
      await this.navigate(path)
    } else {
      this.expanded.add(path)
    }
    return true
  }

  async rename(path: string, rawName: string): Promise<boolean> {
    const problem = nameProblem(rawName)
    if (problem) {
      this.toast(problem)
      return false
    }
    let name = rawName.normalize('NFC')
    const entry = this.entries.find((e) => e.path === path)
    // Keep a note a note: "Plan" for "Idea.md" becomes "Plan.md"; an
    // attachment keeps its type: "north bed" for "north.png" becomes "north bed.png".
    if (entry?.type === 'file' && isNote(path) && !isNote(name)) name += extname(path)
    else if (entry?.type === 'file' && isDrawingPath(path) && !extname(name)) name = withDrawingExtension(name)
    else if (entry?.type === 'file' && !isNote(path) && !extname(name)) name += extname(path)
    const to = join(dirname(path), name)
    if (to === path) return true
    return this.moveTo(path, to)
  }

  async moveInto(path: string, targetDir: string): Promise<boolean> {
    if (isInside(targetDir, path)) {
      if (targetDir !== path) this.toast(strings.tree.moveIntoSelf)
      return false
    }
    const to = join(targetDir, basename(path))
    if (to === path) return false
    if (!(await this.moveTo(path, to))) return false
    if (targetDir) this.expanded.add(targetDir)
    return true
  }

  /** Moves entries into a folder, one after another (a folder takes its own entries along). */
  async moveMany(paths: Iterable<string>, targetDir: string): Promise<number> {
    if (!this.may('organize')) return 0
    const list = outermost(paths).filter((p) => dirname(p) !== targetDir)
    if (list.length > 2) this.toast(strings.tree.moving(list.length), 'info')
    let moved = 0
    for (const p of list) if (await this.moveInto(p, targetDir)) moved++
    this.clearSelection()
    if (list.length > 1 && moved) this.toast(strings.tree.moved(moved), 'info')
    return moved
  }

  /** Drops entries into a folder sorted by hand, in front of `before` (moving them there first). */
  async dropInOrder(paths: readonly string[], folder: string, before: string | null): Promise<void> {
    if (!this.may('organize')) return
    const names: string[] = []
    for (const p of outermost(paths)) {
      if (dirname(p) === folder || (await this.moveInto(p, folder))) names.push(basename(p))
    }
    this.clearSelection()
    if (names.length) await this.placeInOrder(folder, names, before)
  }

  // --- Copies into a soma ------------------------------------------------

  /** The somas a copy can go to: those where the account may create entries. */
  copyTargets = $derived(this.somas.filter((s) => capabilities(s.role).create))

  /** Copies a file or folder into a folder of a soma (this one or another); withFiles brings a note's pictures and files along. */
  async copyTo(path: string, somaId: string, folder: string, withFiles = false): Promise<boolean> {
    const target = this.copyTargets.find((s) => s.id === somaId)
    if (!target) return false
    try {
      const r = await api.copyTo(path, somaId, folder, withFiles)
      this.toast(strings.copy.done(displayName(path), target.name), 'info')
      const first = r.skipped[0]
      if (first) this.toast(strings.tree.skippedFiles(r.skipped.length, `${basename(first.file)} (${first.reason})`))
      return true
    } catch (err) {
      if (err instanceof ApiError && err.code === 'not_copied') this.toast(strings.copy.notCopied(String(err.body.reason ?? '')))
      else this.toast(errorMessage(err))
      return false
    }
  }

  // --- Links ---------------------------------------------------------------

  /** The file whose link dialog is open. */
  linkDialog = $state<string | null>(null)

  /** Opens the entry an internal link points to (it may have moved). */
  async followLink(id: string): Promise<void> {
    try {
      const l = await linksApi.openLink(id)
      for (const dir of ancestors(l.path)) this.expanded.add(dir)
      router.go(l.path, true)
    } catch (err) {
      this.toast(err instanceof ApiError && err.code === 'not_found' ? strings.links.linkGone : errorMessage(err))
      router.go(null, true)
    }
  }

  // --- Sorting and selection ---------------------------------------------

  /** The entries of a folder as the tree shows them. */
  childrenOf(folder: string): TreeNode[] {
    if (folder === '') return this.tree
    let nodes = this.tree
    for (;;) {
      const next = nodes.find((n) => n.type === 'dir' && isInside(folder, n.path))
      if (!next) return []
      if (next.path === folder) return next.children
      nodes = next.children
    }
  }

  /** Sorts the tree for this person; sorting by hand shows the order made by hand. */
  setSort(mode: SortMode): void {
    this.sortMode = mode
    if (this.somaId) storage(`${SORT_KEY}.${this.somaId}`, mode)
  }

  /** Puts entries of a folder in front of `before` (at the end when it is null), by hand. */
  async placeInOrder(folder: string, names: readonly string[], before: string | null): Promise<void> {
    if (!this.may('organize')) return
    const current = this.childrenOf(folder).map((n) => n.name)
    const next = reorder(current, names, before)
    const prev = this.orders
    // Shown at once; the change event brings the stored order to everyone.
    this.orders = { ...prev, [folder]: next }
    try {
      await api.setOrder(folder, next)
    } catch (err) {
      this.orders = prev
      this.toast(errorMessage(err))
    }
  }

  /** ⌘/Ctrl-click: adds or removes one entry (the open note joins the first time). */
  toggleSelected(path: string): void {
    const open = router.notePath
    if (this.selected.size === 0 && open && open !== path && this.entries.some((e) => e.path === open)) this.selected.add(open)
    if (this.selected.has(path)) this.selected.delete(path)
    else this.selected.add(path)
    this.selectAnchor = path
  }

  /** Shift-click: every row shown between the last picked entry (or the open note) and this one. */
  selectRange(path: string): void {
    const rows = visiblePaths(this.tree, this.expanded)
    const from = rows.indexOf(this.selectAnchor ?? router.notePath ?? '')
    const to = rows.indexOf(path)
    if (from < 0 || to < 0) {
      this.toggleSelected(path)
      return
    }
    const [a, b] = from < to ? [from, to] : [to, from]
    for (const p of rows.slice(a, b + 1)) this.selected.add(p)
  }

  clearSelection(): void {
    this.selected.clear()
    this.selectAnchor = null
  }

  private async moveTo(from: string, to: string): Promise<boolean> {
    if (!this.may('organize')) return false
    // Save first: the open note may be moved, or contain synapses to rewrite.
    await this.note?.flush()
    let res: api.MoveResult
    try {
      res = await api.move(from, to, settings.updateSynapses)
    } catch (err) {
      this.toast(errorMessage(err))
      await this.refresh()
      return false
    }
    const moved = res.path
    if (res.updatedSynapses || res.updatedEmbeds)
      this.toast(strings.toasts.synapsesUpdated(res.updatedSynapses ?? 0, res.updatedEmbeds ?? 0, res.updatedNotes ?? 0), 'info')
    if (res.failed?.length) this.toast(strings.toasts.synapsesSkipped(res.failed.length))
    // Carry expanded folders and the open note over to the new location.
    for (const p of [...this.expanded]) {
      if (isInside(p, from)) {
        this.expanded.delete(p)
        this.expanded.add(moved + p.slice(from.length))
      }
    }
    if (this.note && isInside(this.note.path, from)) {
      const next = moved + this.note.path.slice(from.length)
      this.note.path = next
      router.go(next, true)
    }
    await this.refresh()
    // Its own synapses may have been rewritten (relative links).
    void this.note?.revalidate()
    return true
  }

  // --- Search -------------------------------------------------------------

  /** Opens the search in the text of all notes, optionally with a query. */
  openSearch(query?: string): void {
    if (query !== undefined) this.searchQuery = query
    this.sidebarView = 'search'
    layout.showPlaces(true)
    this.searchFocus++
  }

  /**
   * Turns an unlinked mention of target in note into a synapse. Returns
   * whether the mentions should be loaded again (also after a refusal).
   */
  async linkMention(target: string, note: string, mention: api.Mention): Promise<boolean> {
    if (!this.may('write')) return false
    try {
      await api.linkMention(target, note, mention)
      this.toast(strings.details.mentionLinked(displayName(note)), 'info')
    } catch (err) {
      this.toast(errorMessage(err))
    }
    return true
  }

  /** Opens a note and scrolls to a line (search results, backlinks). */
  async openAt(path: string, line: number): Promise<void> {
    await this.navigate(path)
    await this.arrival
    if (line >= 0 && this.note?.path === path) this.scrollRequest = { line, slug: '' }
  }

  async remove(path: string): Promise<void> {
    if (!this.may('organize')) return
    const isDir = this.entries.find((e) => e.path === path)?.type === 'dir'
    const ok = await this.ask({
      title: isDir ? strings.dialogs.deleteFolderTitle : strings.dialogs.deleteNoteTitle,
      message: strings.dialogs.deleteMessage(displayName(path), isDir),
      confirmLabel: strings.dialogs.moveToTrash,
      danger: true,
    })
    if (!ok) return
    try {
      await api.trash(path)
    } catch (err) {
      this.toast(errorMessage(err))
      await this.refresh()
      return
    }
    if (this.note && isInside(this.note.path, path)) {
      this.closeNote()
      router.go(null, true)
    }
    for (const p of [...this.expanded]) if (isInside(p, path)) this.expanded.delete(p)
    await this.refresh()
    this.toast(strings.toasts.movedToTrash(displayName(path)), 'info')
  }

  /** Moves entries to the trash after one question (a folder takes its own entries along). */
  async removeMany(paths: Iterable<string>): Promise<void> {
    if (!this.may('organize')) return
    const list = outermost(paths)
    if (list.length <= 1) {
      if (list[0]) await this.remove(list[0])
      this.clearSelection()
      return
    }
    const ok = await this.ask({
      title: strings.tree.deleteManyTitle(list.length),
      message: strings.tree.deleteManyMessage(list.length),
      confirmLabel: strings.dialogs.moveToTrash,
      danger: true,
    })
    if (!ok) return
    let done = 0
    for (const p of list) {
      try {
        await api.trash(p)
        done++
      } catch (err) {
        this.toast(`${displayName(p)}: ${errorMessage(err)}`)
        continue
      }
      if (this.note && isInside(this.note.path, p)) {
        this.closeNote()
        router.go(null, true)
      }
      for (const e of [...this.expanded]) if (isInside(e, p)) this.expanded.delete(e)
    }
    this.clearSelection()
    await this.refresh()
    if (done) this.toast(strings.tree.movedManyToTrash(done), 'info')
  }

  // --- Navigation -------------------------------------------------------

  /** User-initiated navigation. */
  async navigate(path: string | null): Promise<void> {
    router.go(path)
    layout.opened()
  }

  /** The id of this tab's event stream, for joining notes (NoteHost). */
  stream(): Promise<string> {
    return live.waitStream()
  }

  /** Resolves when the server can't be reached (NoteHost). */
  whenOffline(): Promise<void> {
    return connectivity.whenOffline()
  }

  // --- Offline reading -----------------------------------------------------

  /** A note waiting to be kept on this device (saves come every second or so). */
  private keeping: { soma: string; path: string; content: string; readOnly: boolean } | null = null
  private keepTimer: ReturnType<typeof setTimeout> | undefined

  /** Keeps a note's text for reading it offline (NoteHost). */
  keep(path: string, content: string, readOnly: boolean): void {
    const next = { soma: this.somaId, path, content, readOnly }
    const prev = this.keeping
    if (prev && (prev.soma !== next.soma || prev.path !== next.path)) void offline.keepNote(prev.soma, prev.path, prev.content, prev.readOnly)
    this.keeping = next
    clearTimeout(this.keepTimer)
    this.keepTimer = setTimeout(() => {
      const k = this.keeping
      this.keeping = null
      if (k) void offline.keepNote(k.soma, k.path, k.content, k.readOnly)
    }, 1500)
  }

  /** The text of a note kept on this device (NoteHost). */
  kept(path: string): Promise<offline.KeptNote | null> {
    return offline.keptNote(this.somaId, path)
  }

  private stopKeeping(): void {
    clearTimeout(this.keepTimer)
    this.keeping = null
  }

  /** Routes the events of editing together to the open note. */
  private collabEvent(name: CollabEventName, data: unknown): void {
    if (data === null || typeof data !== 'object') return
    // Each takes only what names its own document.
    for (const n of [this.note, this.opening]) if (n) this.tellNote(n, name, data)
  }

  private tellNote(n: NoteSession, name: CollabEventName, data: object): void {
    switch (name) {
      case 'collab':
        n.receive(data as CollabEvent)
        break
      case 'presence':
        n.presence(data as PresenceEvent)
        break
      case 'saved':
        n.saved(data as SavedEvent)
        break
      case 'notice': {
        const to = n.notice(data as NoticeEvent)
        if (to && router.notePath !== to && this.note === n && !this.opening) router.go(to, true)
        break
      }
    }
  }

  // --- Synapses ----------------------------------------------------------

  /** The note a synapse in fromPath points to, or null if it does not exist yet. */
  resolveSynapse(target: string, markdown: boolean, fromPath: string): string | null {
    return resolveSynapse({ target, markdown }, fromPath, this.notePaths)
  }

  /** The file an attachment reference in fromPath points to, or null. */
  resolveFile(target: string, markdown: boolean, fromPath: string): string | null {
    return resolveFile({ target, markdown }, fromPath, this.filePaths)
  }

  /**
   * Uploads files into a folder (taken names get a " (n)" suffix) and
   * returns the stored paths; failures are reported and skipped.
   */
  async upload(files: readonly File[], folder: string, rename?: (f: File) => string): Promise<string[]> {
    if (!this.may('create')) return []
    const stored: string[] = []
    for (const f of files) {
      const name = (rename?.(f) ?? f.name).normalize('NFC')
      const problem = nameProblem(name)
      if (problem) {
        this.toast(`${name}: ${problem}`)
        continue
      }
      try {
        stored.push((await api.uploadFile(join(folder, name), f)).path)
      } catch (err) {
        this.toast(strings.files.uploadFailed(name, errorMessage(err)))
      }
    }
    if (stored.length) {
      if (folder) this.expanded.add(folder)
      await this.refresh()
    }
    return stored
  }

  /** Uploads files dropped on the tree or picked in the file dialog, and says how it went. */
  async uploadInto(files: readonly File[], folder: string): Promise<void> {
    if (files.length > 1 || files.some((f) => f.size > 2 << 20)) this.toast(strings.files.uploading(files.length), 'info')
    const stored = await this.upload(files, folder)
    if (stored.length) this.toast(strings.files.uploaded(stored.length), 'info')
    // A single file opens right away.
    if (stored.length === 1 && files.length === 1) await this.navigate(stored[0]!)
  }

  /**
   * Uploads what was dropped from the computer, folders included: their
   * structure is created in folder (existing folders are used), the files go
   * into it. Problems are collected into one message.
   */
  async uploadDropped(entries: readonly FileSystemEntry[], folder: string): Promise<void> {
    if (!this.may('create')) return
    const dropped = await readDropped(entries, MAX_DROP_FILES)
    if (dropped.truncated) this.toast(strings.tree.tooManyFiles(MAX_DROP_FILES))
    if (dropped.files.length > 1) this.toast(strings.files.uploading(dropped.files.length), 'info')
    let skipped = 0
    let reason = ''
    const skip = (name: string, why: string) => {
      skipped++
      reason ||= `${name}: ${why}`
    }
    // Folders that could not be made: nothing goes into them.
    const failed: string[] = []
    const blocked = (dir: string) => failed.some((f) => isInside(dir, f))
    let made = 0
    for (const raw of dropped.folders) {
      const rel = raw.normalize('NFC')
      if (blocked(rel)) continue
      const problem = nameProblem(basename(rel))
      if (problem) {
        failed.push(rel)
        skip(rel, problem)
        continue
      }
      try {
        await api.createFolder(join(folder, rel))
        made++
      } catch (err) {
        if (err instanceof ApiError && err.code === 'exists') continue
        failed.push(rel)
        skip(rel, errorMessage(err))
      }
    }
    let stored = 0
    for (const { dir, file } of dropped.files) {
      const rel = dir.normalize('NFC')
      const name = file.name.normalize('NFC')
      if (rel && blocked(rel)) continue
      const problem = nameProblem(name)
      if (problem) {
        skip(name, problem)
        continue
      }
      try {
        await api.uploadFile(join(join(folder, rel), name), file)
        stored++
      } catch (err) {
        skip(name, errorMessage(err))
      }
    }
    if (folder) this.expanded.add(folder)
    for (const f of dropped.folders) if (!f.includes('/') && !blocked(f.normalize('NFC'))) this.expanded.add(join(folder, f.normalize('NFC')))
    await this.refresh()
    if (stored || made) this.toast(strings.tree.uploadedFolders(stored, made), 'info')
    if (skipped) this.toast(strings.tree.skippedFiles(skipped, reason))
  }

  /** How a stored file is best written in a note: its name, or its path if the name is ambiguous. */
  embedTarget(path: string, fromPath: string): string {
    const name = basename(path)
    return this.resolveFile(name, false, fromPath) === path ? name : path
  }

  /** Follows a synapse; an unresolved one creates its note first. */
  async openSynapse(target: string, markdown: boolean, fromPath: string): Promise<void> {
    const resolved = this.resolveSynapse(target, markdown, fromPath)
    if (resolved) {
      await this.navigate(resolved)
      return
    }
    if (!this.may('create')) return
    const path = markdown ? normalizePath(join(dirname(fromPath), target)) : newNotePath(target, fromPath)
    if (!path) {
      this.toast(strings.errors.byCode.invalid_path!)
      return
    }
    const problem = nameProblem(basename(path))
    if (problem) {
      this.toast(problem)
      return
    }
    try {
      await api.createNote(path)
    } catch (err) {
      if (!(err instanceof ApiError && err.code === 'exists')) {
        this.toast(errorMessage(err))
        return
      }
    }
    for (const dir of ancestors(path)) this.expanded.add(dir)
    await this.refresh()
    this.focusNext = path
    await this.navigate(path)
  }

  // --- Daily notes -------------------------------------------------------

  /** The day the open note is the daily note of, or null. */
  dailyDay = $derived(this.note ? dailyDate(this.somaSettings, this.note.path) : null)

  /**
   * Opens the daily note of a day (today without one). A missing one opens as
   * an empty page: its file and folder appear with the first change.
   */
  async openDaily(day: Date = new Date()): Promise<void> {
    if (!this.somaId) return
    if (!this.treeLoaded) await this.refresh()
    await this.settingsLoad
    const problem = dailyProblem(this.somaSettings, day)
    if (problem) {
      this.toast(strings.daily.badFormat(problem))
      return
    }
    const path = dailyPath(this.somaSettings, day)
    if (!this.notePaths.includes(path)) {
      if (!this.can.create) {
        this.toast(strings.daily.missing, 'info')
        return
      }
      this.focusNext = path
      // It was open and got deleted: begin it anew.
      if (this.note?.path === path && this.note.status === 'missing') {
        this.closeNote()
        this.openPath(path)
      }
    }
    await this.navigate(path)
  }

  /** What a missing daily note starts with: the template, or nothing (NoteHost). */
  async draft(path: string): Promise<string | null> {
    if (!this.can.create) return null
    await this.settingsLoad
    const s = this.somaSettings
    const day = dailyDate(s, path)
    if (!day || dailyPath(s, day) !== path) return null
    if (!s.dailyTemplate) return ''
    try {
      return fillTemplate((await api.readNote(s.dailyTemplate)).content, dailyContext(s, startOfDay(day), new Date()))
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) this.toast(strings.daily.templateMissing(s.dailyTemplate), 'info')
      else this.toast(errorMessage(err))
      return ''
    }
  }

  /** Creates the note of a draft; false when it exists already (NoteHost). */
  async create(path: string, content: string): Promise<boolean> {
    // Whoever is typing stays in the editor.
    settings.view = 'edit'
    try {
      await api.createNote(path, content)
    } catch (err) {
      if (err instanceof ApiError && err.code === 'exists') return false
      throw err
    }
    void this.refresh()
    return true
  }

  /** The existing daily note before (-1) or after (1) the open one. */
  adjacentDaily(step: 1 | -1): string | null {
    const day = this.dailyDay
    return day ? adjacentDaily(this.somaSettings, this.notePaths, day, step) : null
  }

  /** The note a drawing was opened from: "Done" goes back there. */
  drawingReturn: string | null = null

  /**
   * Asks for a name (a dated one filled in), creates the drawing next to the
   * open note, embeds it at the cursor and opens it in the editor.
   */
  async insertDrawing(): Promise<void> {
    const n = this.note
    if (!n || n.readOnly || !this.may('create')) return
    const now = new Date()
    const p = (v: number) => String(v).padStart(2, '0')
    const stamp = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}${p(now.getMinutes())}`
    const raw = await this.prompt({
      title: strings.drawing.nameTitle,
      text: strings.drawing.nameText,
      label: strings.tree.drawingName,
      value: strings.drawing.defaultName(stamp),
      confirmLabel: strings.drawing.create,
    })
    if (raw === null || this.note !== n) return
    const name = withDrawingExtension(raw.trim().normalize('NFC'))
    const problem = nameProblem(name)
    if (problem) {
      this.toast(problem)
      return
    }
    let path: string
    try {
      path = (await drawingsApi.createDrawing(join(dirname(n.path), name))).path
    } catch (err) {
      this.toast(errorMessage(err))
      return
    }
    await this.refresh()
    if (this.note !== n || !n.insertBlock(`![[${this.embedTarget(path, n.path)}]]`)) return
    await this.navigate(path)
  }

  /** Leaves the drawing editor. */
  closeDrawing(path: string): void {
    const back = this.drawingReturn
    this.drawingReturn = null
    if (this.note?.path === path) void this.navigate(back && back !== path ? back : null)
  }

  /** Follows the URL: opens the note it names (or none). */
  openPath(path: string | null): void {
    if ((this.opening ?? this.note)?.path === path) return
    this.stopOpening()
    const prev = this.note
    if (path && isDrawingPath(path)) {
      if (prev && isNote(prev.path)) this.drawingReturn = prev.path
    } else {
      this.drawingReturn = null
    }
    if (path === null) {
      this.show(null)
      return
    }
    this.lastNotePath = path
    // Back again before the other one was there.
    if (prev?.path === path) return
    const session = new NoteSession(path, this)
    session.autofocus = this.focusNext === path
    this.focusNext = null
    const loaded = session.load()
    for (const dir of ancestors(path)) this.expanded.add(dir)
    if (!prev || session.status !== 'loading') {
      this.show(session)
      return
    }
    // The open note stays until the next one is there, so nothing flashes; a
    // slow one says that it loads.
    this.opening = session
    this.arrival = Promise.race([loaded, new Promise((done) => setTimeout(done, PATIENCE))]).then(() => {
      if (this.opening !== session) return
      this.opening = null
      this.show(session)
    })
  }

  /** Puts a note in the place of the open one, whose last changes are sent. */
  private show(next: NoteSession | null): void {
    const prev = this.note
    this.note = next
    if (prev) void prev.flush().finally(() => prev.close())
  }

  private stopOpening(): void {
    this.opening?.close()
    this.opening = null
  }

  private closeNote(): void {
    this.note?.close()
    this.note = null
  }

  // --- Dialogs and notifications -----------------------------------------

  ask(req: Omit<ConfirmRequest, 'resolve'>): Promise<boolean> {
    this.confirmRequest?.resolve(false)
    return new Promise((resolve) => {
      this.confirmRequest = { ...req, resolve }
    })
  }

  /** Asks for a line of text (e.g. a name); null if cancelled. */
  prompt(req: Omit<PromptRequest, 'resolve'>): Promise<string | null> {
    this.promptRequest?.resolve(null)
    return new Promise((resolve) => {
      this.promptRequest = { ...req, resolve }
    })
  }

  answerPrompt(value: string | null): void {
    const req = this.promptRequest
    this.promptRequest = null
    req?.resolve(value)
  }

  answer(ok: boolean): void {
    const req = this.confirmRequest
    this.confirmRequest = null
    req?.resolve(ok)
  }

  toast(text: string, kind: 'error' | 'info' = 'error'): void {
    // Offline, the banner says it once; failed requests don't repeat it.
    if (connectivity.offline && text === strings.errors.byCode.network) return
    const id = ++this.toastId
    this.toasts.push({ id, text, kind })
    setTimeout(() => this.dismiss(id), kind === 'error' ? 7000 : 4000)
  }

  dismiss(id: number): void {
    this.toasts = this.toasts.filter((t) => t.id !== id)
  }
}

export const app = new App()
