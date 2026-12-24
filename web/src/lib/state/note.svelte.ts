import { getSyncedVersion, receiveUpdates, sendableUpdates } from '@codemirror/collab'
import { ChangeSet, Text } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { ApiError } from '../api/client'
import * as collab from '../api/collab'
import type { CollabEvent, NoticeEvent, Peer, PresenceEvent, SavedEvent, WireUpdate } from '../api/collab'
import { errorMessage } from '../errors'
import { isNote } from '../paths'
import { strings } from '../strings'
import { editProperties, type PropertyEdit } from '../frontmatter'

export type NoteStatus = 'loading' | 'ready' | 'missing' | 'unsupported' | 'too-large' | 'error' | 'offline'

/** A note's text kept on this device (lib/offline/store.ts). */
export interface KeptCopy {
  content: string
  readOnly: boolean
  at: Date
}

export interface NoteHost {
  toast(text: string, kind?: 'error' | 'info'): void
  /** Whether the account may change notes in the open soma (not a viewer). */
  readonly canEdit: boolean
  /** The id of this tab's event stream (waits until it is connected). */
  stream(): Promise<string>
  /** Resolves as soon as the server cannot be reached (at once if it can't now). */
  whenOffline(): Promise<void>
  /** Keeps the note's text on this device, for reading it offline. */
  keep(path: string, content: string, readOnly: boolean): void
  /** The text kept on this device, or null. */
  kept(path: string): Promise<KeptCopy | null>
  /** The open soma: a note is only created and joined while it is the same. */
  readonly somaId: string
  /** The text a missing note may be begun with (a daily note), or null. */
  draft(path: string): Promise<string | null>
  /** Creates the note of a draft; false when someone else did already. */
  create(path: string, content: string): Promise<boolean>
}

/** How long typing collects before it is sent. */
const PUSH_DELAY = 60
/** How often the cursor is shared at most. */
const PRESENCE_DELAY = 120

const toWire = (u: { clientID: string; changes: ChangeSet }): WireUpdate => ({ clientID: u.clientID, changes: u.changes.toJSON() })
const fromWire = (u: WireUpdate) => ({ clientID: u.clientID, changes: ChangeSet.fromJSON(u.changes) })

/**
 * One open note, edited together with everyone else who has it open. The
 * document lives in the editor (CodeMirror with @codemirror/collab, which
 * stays mounted while the note is open, also in the reading view); this
 * session talks to the server: it sends local changes for the version the
 * editor has seen, applies everyone's changes that arrive on the event
 * stream, catches up after gaps and rejoins after a reconnect. The server
 * writes the note to its file; nothing is saved from here.
 */
export class NoteSession {
  path = $state('')
  /** The front matter is shown as YAML instead of the form, while the note is open. */
  propertiesText = $state(false)
  status = $state<NoteStatus>('loading')
  /** The text as the editor shows it (reading view, outline, word count). */
  content = $state('')
  /** The file cannot be written (a symbolic link). */
  fileReadOnly = $state(false)
  /** The others in this note. */
  peers = $state.raw<Peer[]>([])
  /** Bumped when the editor has to start over with a new document. */
  generation = $state(0)
  /** Local changes the server has not confirmed yet. */
  pending = $state(0)
  /** The version the editor is at, and the version written to the file. */
  synced = $state(0)
  savedVersion = $state(0)
  /** Sending failed and is being retried. */
  offline = $state(false)
  failed = $state(false)
  /** Put the cursor into the editor once loaded (e.g. for a new note). */
  autofocus = $state(false)
  /** Shown from the copy kept on this device (offline), since when it was kept. */
  offlineCopy = $state.raw<Date | null>(null)
  /** Nothing is written yet: the first change creates the note. */
  draft = $state(false)

  /** Document instance on the server; events of other instances are ignored. */
  doc = ''
  /** Version the editor starts from (for a newly created editor). */
  startVersion = 0
  readonly clientID = Math.random().toString(36).slice(2, 12)
  /** Where the cursor and the scroll position were (restored after a restart of the editor). */
  lastSelection: { anchor: number; head: number } | null = null
  lastScroll = 0
  lastFocused = false

  private host: NoteHost
  private stream = ''
  private peerId = ''
  private view: EditorView | null = null
  /** The open editor, for measuring where things are in it. */
  editor = $state.raw<EditorView | null>(null)
  /** The note chosen in the list that opens while typing "[[", and where. */
  suggestion = $state.raw<{ path: string; pos: number } | null>(null)
  /** The text at the synced version: the base for bringing back local changes. */
  private base: Text = Text.empty
  private pushTimer: ReturnType<typeof setTimeout> | undefined
  private presenceTimer: ReturnType<typeof setTimeout> | undefined
  private pushing: Promise<void> | null = null
  private pulling: Promise<void> | null = null
  private rejoining: Promise<void> | null = null
  private beginning: Promise<boolean> | null = null
  private wantSave = false
  /** A push was accepted up to this version; its confirmation is on the way. */
  private awaiting = 0
  private closed = false

  constructor(path: string, host: NoteHost) {
    this.path = path
    this.host = host
  }

  /** Nothing can be changed: a symbolic link, the soma is only shared for reading, or an offline copy. */
  get readOnly(): boolean {
    return this.fileReadOnly || !this.host.canEdit || this.offlineCopy !== null
  }

  /**
   * Why nothing can be changed. The server marks notes read-only for viewers
   * too, so the role decides first; a symbolic link otherwise.
   */
  get readOnlyReason(): 'offline' | 'viewer' | 'file' | null {
    if (this.offlineCopy) return 'offline'
    if (!this.host.canEdit) return 'viewer'
    return this.fileReadOnly ? 'file' : null
  }

  /** Changes exist that are not in the file yet. */
  get unsaved(): boolean {
    return this.pending > 0 || this.synced > this.savedVersion
  }

  async load(): Promise<void> {
    if (!isNote(this.path)) {
      this.status = 'unsupported'
      return
    }
    // A copy shown offline stays until the live document is there.
    if (!this.offlineCopy) this.status = 'loading'
    try {
      // Without the server the copy kept on this device is shown, read-only.
      const stream = await Promise.race([this.host.stream(), this.host.whenOffline().then(() => null)])
      if (stream === null) {
        await this.showKept()
        return
      }
      const j = await collab.join(this.path, stream)
      if (this.closed) {
        void collab.leave(this.path, stream).catch(() => {})
        return
      }
      if (this.offlineCopy) {
        if (this.view) this.detach(this.view)
        this.offlineCopy = null
        this.generation++ // a new editor for the live document
      }
      this.accept(j, stream)
      this.status = 'ready'
      this.host.keep(this.path, j.text, j.readOnly)
    } catch (err) {
      if (this.closed) return
      if (err instanceof ApiError && err.status === 0) await this.showKept()
      else if (err instanceof ApiError && err.status === 404) await this.showMissing()
      else if (err instanceof ApiError && err.code === 'not_a_note') this.status = 'unsupported'
      else if (err instanceof ApiError && err.code === 'too_large') this.status = 'too-large'
      else this.status = 'error'
    }
  }

  /** Shows the copy kept on this device; without one the note can't be shown offline. */
  private async showKept(): Promise<void> {
    if (this.offlineCopy) return // shown already
    const kept = await this.host.kept(this.path)
    if (this.closed) return
    if (!kept) {
      this.status = 'offline'
      return
    }
    this.offlineCopy = kept.at
    this.doc = ''
    this.startVersion = 0
    this.synced = 0
    this.savedVersion = 0
    this.pending = 0
    this.content = kept.content
    this.base = Text.of(kept.content.split('\n'))
    this.fileReadOnly = kept.readOnly
    this.peers = []
    this.status = 'ready'
  }

  /** There is no such note; a daily note opens as an empty page to begin it on. */
  private async showMissing(): Promise<void> {
    // One that was open and is gone stays gone.
    const text = this.doc ? null : await this.host.draft(this.path)
    if (this.closed) return
    if (text === null) {
      this.status = 'missing'
      return
    }
    this.base = Text.of(text.replace(/^\ufeff/, '').split(/\r\n?|\n/))
    this.content = this.base.toString()
    this.startVersion = 0
    this.synced = 0
    this.savedVersion = 0
    this.pending = 0
    this.fileReadOnly = false
    this.peers = []
    this.draft = true
    this.status = 'ready'
  }

  /**
   * Creates the note of a draft and joins it. The editor simply goes on: the
   * file starts with the text the draft started with, and what was typed since
   * is sent like any change. With whole (the note is being left), the file gets
   * everything at once. Without create, someone else has made the note.
   */
  begin({ whole = false, create = true } = {}): Promise<boolean> {
    this.beginning ??= (async () => {
      const soma = this.host.somaId
      const text = whole ? this.content : this.base.toString()
      try {
        if (create && !(await this.host.create(this.path, text))) whole = false
        const base = whole ? text : this.base.toString()
        const stream = await this.host.stream()
        if (this.closed || this.host.somaId !== soma) return false
        let j = await collab.join(this.path, stream)
        const view = this.view
        if (view && j.version === 0 && j.text === this.base.toString()) {
          this.accept(j, stream)
          this.content = view.state.doc.toString()
          this.pending = sendableUpdates(view.state).length
        } else {
          // It holds something else already: what was typed here is merged in.
          const mine = this.content
          if (mine !== base) j = await collab.join(this.path, stream, { doc: '', base, mine })
          if (view) this.detach(view)
          this.accept(j, stream)
          this.generation++
          if (j.conflict) this.host.toast(strings.collab.conflict, 'info')
        }
        this.draft = false
        return true
      } catch (err) {
        if (!create || this.closed) return false
        // The text stays in the editor, and it is tried again.
        const busy = err instanceof ApiError && (err.status === 0 || err.status === 503 || err.status === 429)
        this.offline = err instanceof ApiError && err.status === 0
        this.failed = !busy
        if (busy) this.schedulePush(2000)
        else this.host.toast(strings.toasts.saveFailed(errorMessage(err)))
        return false
      } finally {
        this.beginning = null
      }
    })()
    return this.beginning
  }

  private accept(j: collab.Joined, stream: string): void {
    this.awaiting = 0
    this.stream = stream
    this.doc = j.doc
    this.startVersion = j.version
    this.synced = j.version
    this.savedVersion = j.saved
    this.content = j.text
    this.base = Text.of(j.text.split('\n'))
    this.fileReadOnly = j.readOnly
    this.peerId = j.peer
    this.peers = j.peers.filter((p) => p.id !== j.peer)
    this.pending = 0
    this.offline = false
    this.failed = false
  }

  // --- The editor ----------------------------------------------------------

  /** The editor for this note is ready (or was created again). */
  attach(view: EditorView): void {
    this.view = view
    this.editor = view
    // Updates that arrived before the editor existed were skipped.
    void this.pull()
  }

  /**
   * Puts a block (an embed) on its own line at the cursor, as a user edit.
   * False without an editor or when the note can't be changed.
   */
  insertBlock(text: string): boolean {
    const v = this.view
    if (!v || this.readOnly) return false
    const pos = v.state.selection.main.head
    const line = v.state.doc.lineAt(pos)
    const before = pos > line.from ? '\n' : ''
    const after = pos < line.to ? '\n' : ''
    v.dispatch({
      changes: { from: pos, insert: before + text + after },
      selection: { anchor: pos + before.length + text.length },
      userEvent: 'input',
    })
    return true
  }

  detach(view: EditorView): void {
    if (this.view !== view) return
    this.lastSelection = { anchor: view.state.selection.main.anchor, head: view.state.selection.main.head }
    this.lastScroll = view.scrollDOM.scrollTop
    this.lastFocused = view.hasFocus
    this.view = null
    this.editor = null
    this.suggestion = null
  }

  /** The document in the editor changed (typing, or updates received). */
  changed(view: EditorView): void {
    if (view !== this.view) return
    this.content = view.state.doc.toString()
    this.pending = sendableUpdates(view.state).length
    if (this.pending > 0) this.schedulePush()
  }

  /** The cursor moved: tell the others (shortly, and not too often). */
  selectionChanged(view: EditorView): void {
    if (view !== this.view || this.closed) return
    clearTimeout(this.presenceTimer)
    this.presenceTimer = setTimeout(() => {
      const v = this.view
      if (!v || this.closed || this.status !== 'ready' || this.offlineCopy || this.draft) return
      const { anchor, head } = v.state.selection.main
      collab.presence(this.path, this.stream, this.doc, v.hasFocus ? { anchor, head } : null).catch(() => {})
    }, PRESENCE_DELAY)
  }

  /** Ticks or unticks the task on a 0-based line (reading view). */
  /** Changes the properties (the front matter) through the editor, like a task toggle. */
  editProperties(edit: PropertyEdit): boolean {
    const view = this.view
    if (!view || this.readOnly) return false
    const changes = editProperties(view.state.doc.toString(), edit)
    if (!changes) return false
    if (changes.length) view.dispatch({ changes, userEvent: 'input.properties' })
    return true
  }

  toggleTask(line: number): void {
    const view = this.view
    if (!view || this.readOnly || line < 0 || line >= view.state.doc.lines) return
    const l = view.state.doc.line(line + 1)
    const m = /\[( |x|X)\]/.exec(l.text)
    if (!m) return
    const at = l.from + m.index + 1
    view.dispatch({ changes: { from: at, to: at + 1, insert: m[1] === ' ' ? 'x' : ' ' }, userEvent: 'input' })
  }

  // --- Sending ---------------------------------------------------------------

  private schedulePush(delay = PUSH_DELAY): void {
    if (this.readOnly || this.closed) return
    clearTimeout(this.pushTimer)
    this.pushTimer = setTimeout(() => void this.push(), delay)
  }

  /** Sends local changes now; with save, the server writes the file at once (⌘S). */
  async push(save = false): Promise<void> {
    clearTimeout(this.pushTimer)
    if (this.draft && (this.pending === 0 || !(await this.begin()))) return
    if (save) this.wantSave = true
    if (this.pushing) await this.pushing
    const view = this.view
    if (!view || this.closed || this.readOnly || this.status !== 'ready') return
    const updates = sendableUpdates(view.state)
    if (updates.length === 0 && !this.wantSave) return
    const version = getSyncedVersion(view.state)
    // Sent already and not confirmed yet: sending them again would only be
    // refused. apply() sends the rest once the confirmation is in.
    if (version < this.awaiting) return
    const saveNow = this.wantSave
    this.wantSave = false
    this.pushing = (async () => {
      try {
        const r = await collab.push(this.path, this.stream, this.doc, version, updates.map(toWire), saveNow)
        this.offline = false
        this.failed = false
        this.awaiting = r.version
        // The confirmation comes on the event stream; should it be late, ask.
        setTimeout(() => {
          if (this.view && getSyncedVersion(this.view.state) < r.version) void this.pull()
        }, 600)
      } catch (err) {
        this.handlePushError(err, saveNow)
      } finally {
        this.pushing = null
      }
    })()
    await this.pushing
  }

  private handlePushError(err: unknown, save: boolean): void {
    if (this.closed) return
    if (save) this.wantSave = true
    if (!(err instanceof ApiError)) {
      this.failed = true
      return
    }
    switch (true) {
      case err.code === 'version_mismatch':
        // Others were faster: catch up (our changes are rebased), then send again.
        void this.pull().then(() => this.schedulePush(0))
        return
      case err.code === 'resync' || err.code === 'unknown_stream':
        void this.rejoin()
        return
      case err.status === 0 || err.status === 503 || err.status === 429:
        this.offline = err.status === 0
        this.schedulePush(err.status === 429 ? 500 : 2000)
        return
      case err.status === 403:
        return // no longer allowed to edit (became a reader); the editor locks itself
      default:
        this.failed = true
        this.host.toast(strings.toasts.saveFailed(errorMessage(err)))
    }
  }

  /** Sends pending changes (before switching notes or moving files). */
  async flush(): Promise<void> {
    if (this.draft && !this.beginning) {
      if (this.pending > 0) await this.begin({ whole: true })
      return
    }
    if (this.pending > 0 || this.pushing) await this.push()
  }

  // --- Receiving -------------------------------------------------------------

  /** Updates from the event stream. */
  receive(e: CollabEvent): void {
    const view = this.view
    if (e.doc !== this.doc || !view || this.closed) return
    const v = getSyncedVersion(view.state)
    if (e.from > v) {
      void this.pull() // missed something
      return
    }
    const fresh = e.updates.slice(v - e.from)
    if (fresh.length) this.apply(fresh)
  }

  private apply(updates: WireUpdate[]): void {
    const view = this.view
    if (!view) return
    const parsed = updates.map(fromWire)
    for (const u of parsed) this.base = u.changes.apply(this.base)
    view.dispatch(receiveUpdates(view.state, parsed))
    this.synced = getSyncedVersion(view.state)
    this.pending = sendableUpdates(view.state).length
    this.content = view.state.doc.toString()
    if (this.pending > 0 && this.synced >= this.awaiting) this.schedulePush()
  }

  /** Catches up with the server after a gap. */
  pull(): Promise<void> {
    this.pulling ??= (async () => {
      try {
        const view = this.view
        if (!view || this.closed || this.status !== 'ready' || this.offlineCopy || this.draft) return
        const from = getSyncedVersion(view.state)
        const r = await collab.pull(this.path, this.doc, from)
        if (this.view !== view || getSyncedVersion(view.state) !== from) return
        if (r.updates.length) this.apply(r.updates)
      } catch (err) {
        if (err instanceof ApiError && err.code === 'resync') void this.rejoin()
      } finally {
        this.pulling = null
      }
    })()
    return this.pulling
  }

  /**
   * Joins again with the current stream (after a reconnect, or when the
   * server lost the document). Local changes the server never confirmed are
   * sent along and merged in.
   */
  rejoin(): Promise<void> {
    this.rejoining ??= (async () => {
      try {
        if (this.closed || this.status !== 'ready' || this.offlineCopy || this.draft) return
        const stream = await this.host.stream()
        const view = this.view
        const mine = view ? view.state.doc.toString() : this.content
        const base = this.base.toString()
        const j = await collab.join(this.path, stream, mine !== base ? { doc: this.doc, base, mine } : undefined)
        if (this.closed) return
        if (j.doc === this.doc && view) {
          // The same document: catch up and send what is still open.
          this.stream = stream
          this.peerId = j.peer
          this.peers = j.peers.filter((p) => p.id !== j.peer)
          this.savedVersion = Math.max(this.savedVersion, j.saved)
          this.fileReadOnly = j.readOnly
          await this.pull()
          if (sendableUpdates(view.state).length) this.schedulePush(0)
          return
        }
        if (view) this.detach(view)
        this.accept(j, stream)
        this.generation++ // a new editor for the new document
        if (j.conflict) this.host.toast(strings.collab.conflict, 'info')
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) this.status = 'missing'
        else if (err instanceof ApiError && err.status === 0) this.offline = true
      } finally {
        this.rejoining = null
      }
    })()
    return this.rejoining
  }

  presence(e: PresenceEvent): void {
    if (e.doc === this.doc) this.peers = e.peers.filter((p) => p.id !== this.peerId)
  }

  saved(e: SavedEvent): void {
    if (e.doc !== this.doc) return
    this.savedVersion = Math.max(this.savedVersion, e.version)
    this.failed = false
    // The text the server confirmed, kept for reading offline.
    this.host.keep(this.path, this.base.toString(), this.fileReadOnly)
  }

  /** Something happened to the note; returns the new path after a rename. */
  notice(e: NoticeEvent): string | null {
    if (e.doc !== this.doc) return null
    switch (e.kind) {
      case 'renamed':
        if (e.to) this.path = e.to
        return e.to ?? null
      case 'removed':
        this.status = 'missing'
        break
      case 'merged':
        this.host.toast(strings.collab.merged, 'info')
        break
      case 'conflict':
        this.host.toast(strings.collab.conflict, 'info')
        break
      case 'save_failed':
        this.failed = true
        break
      case 'read_only':
        this.fileReadOnly = true
        break
    }
    return null
  }

  // --- Lifecycle -----------------------------------------------------------------

  close(): void {
    if (this.closed) return
    this.closed = true
    clearTimeout(this.pushTimer)
    clearTimeout(this.presenceTimer)
    if (this.stream && this.doc) void collab.leave(this.path, this.stream).catch(() => {})
  }

  /** The note changed on disk (event stream): only matters if it was missing or not begun. */
  async changedOnDisk(): Promise<void> {
    if (this.draft && !this.closed) await this.begin({ create: false })
    if (this.status === 'missing' && !this.closed) await this.load()
  }

  /** After reconnecting: join again with the new stream. */
  async revalidate(): Promise<void> {
    if (this.closed) return
    if (this.draft) {
      if (this.pending > 0) this.schedulePush(0)
      return
    }
    if (this.status === 'missing' || this.status === 'error' || this.status === 'offline' || this.offlineCopy) await this.load()
    else if (this.status === 'ready') await this.rejoin()
  }
}
