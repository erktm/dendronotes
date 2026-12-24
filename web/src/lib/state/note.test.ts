import { afterEach, describe, expect, it, vi } from 'vitest'
import { collab } from '@codemirror/collab'
import { ChangeSet, EditorState, Text, Transaction, type TransactionSpec } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { ApiError } from '../api/client'
import type { CollabEvent, WireUpdate } from '../api/collab'

// An in-memory server with the rules of internal/collab: pushes only on the
// current version, every update goes to everyone (in order, sometimes late,
// sometimes lost), pull catches up.
const server = vi.hoisted(() => ({
  doc: 'd1',
  text: '',
  version: 0,
  recovered: null as null | { doc: string; base: string; mine: string },
  updates: [] as WireUpdate[],
  listeners: new Map<string, (e: CollabEvent) => void>(),
  dropEvery: 0,
  sent: 0,
  missing: false,
}))

vi.mock('../api/collab', async () => {
  const { ChangeSet: CS, Text: T } = await import('@codemirror/state')
  const { ApiError: Err } = await import('../api/client')
  const wait = () => new Promise((r) => setTimeout(r, Math.random() * 15))
  const queues = new Map<string, Promise<void>>()
  return {
    join: async (_path: string, stream: string, recover?: { doc: string; base: string; mine: string }) => {
      await wait()
      if (server.missing) throw new Err(404, 'not_found')
      if (recover && recover.doc !== server.doc) {
        server.recovered = recover
        server.text = recover.mine // nobody else changed it meanwhile
      }
      return {
      doc: server.doc,
      version: server.version,
      text: server.text,
      readOnly: false,
      saved: 0,
      peer: stream,
      peers: [],
      }
    },
    leave: async () => ({ ok: true }),
    presence: async () => ({ ok: true }),
    pull: async (_p: string, _d: string, version: number) => {
      await wait()
      return { updates: server.updates.slice(version), version: server.version }
    },
    push: async (path: string, _s: string, doc: string, version: number, updates: WireUpdate[]) => {
      await wait()
      if (doc !== server.doc) throw new Err(410, 'resync')
      if (version !== server.version) throw new Err(409, 'version_mismatch', { version: server.version })
      let text = T.of(server.text.split('\n'))
      for (const u of updates) text = CS.fromJSON(u.changes).apply(text)
      server.text = text.toString()
      const from = server.version
      server.updates.push(...updates)
      server.version += updates.length
      const e = { path, doc, from, updates }
      for (const [id, listener] of server.listeners) {
        // Delivered in order per stream, after a random delay; now and then lost.
        const lost = server.dropEvery > 0 && ++server.sent % server.dropEvery === 0
        const q = (queues.get(id) ?? Promise.resolve()).then(wait).then(() => {
          if (!lost) listener(e)
        })
        queues.set(id, q)
      }
      return { version: server.version }
    },
  }
})

const { NoteSession } = await import('./note.svelte')
type NoteHost = import('./note.svelte').NoteHost

/** Just enough of an EditorView: state, dispatch and the editor's listener. */
class FakeView {
  state: EditorState
  hasFocus = false
  scrollDOM = { scrollTop: 0 }
  onChange: () => void = () => {}

  constructor(doc: string, startVersion: number, clientID: string) {
    this.state = EditorState.create({ doc, extensions: [collab({ startVersion, clientID })] })
  }

  dispatch(tr: Transaction | TransactionSpec): void {
    const t = tr instanceof Transaction ? tr : this.state.update(tr)
    this.state = t.state
    if (t.docChanged) this.onChange()
  }
}

/** A host that is always online unless told otherwise, and keeps nothing. */
function host(stream: string, canEdit = true, extra: Partial<NoteHost> = {}): NoteHost {
  return {
    toast: () => {},
    canEdit,
    stream: async () => stream,
    whenOffline: () => new Promise<void>(() => {}),
    keep: () => {},
    kept: async () => null,
    somaId: 'soma',
    draft: async () => null,
    create: async () => true,
    ...extra,
  }
}

async function open(stream: string) {
  const h = host(stream)
  const s = new NoteSession('Shared.md', h)
  await s.load()
  const view = new FakeView(s.content, s.startVersion, s.clientID)
  const v = view as unknown as EditorView
  view.onChange = () => s.changed(v)
  s.attach(v)
  server.listeners.set(stream, (e) => s.receive(e))
  return { s, view }
}

const settle = async (check: () => boolean) => {
  for (let i = 0; i < 300 && !check(); i++) await new Promise((r) => setTimeout(r, 20))
}

afterEach(() => {
  server.listeners.clear()
})

describe('NoteSession (editing together)', () => {
  it('converges when several people type at the same time', async () => {
    Object.assign(server, { doc: 'd1', text: 'start\n', version: 0, updates: [], dropEvery: 7, sent: 0 })
    const tabs = await Promise.all(['a', 'b', 'c'].map(open))
    // Editors never split a character made of two UTF-16 units.
    const whole = (doc: Text, pos: number) => (pos > 0 && /[\ud800-\udbff]/.test(doc.sliceString(pos - 1, pos)) ? pos + 1 : pos)
    for (let round = 0; round < 25; round++) {
      for (const { view } of tabs) {
        const len = view.state.doc.length
        const from = whole(view.state.doc, Math.floor(Math.random() * (len + 1)))
        const to = whole(view.state.doc, Math.min(len, from + Math.floor(Math.random() * 3)))
        view.dispatch({ changes: { from, to, insert: ['x', 'ü', '😀', '\n', ''][round % 5]! }, userEvent: 'input' })
      }
      await new Promise((r) => setTimeout(r, Math.random() * 30))
    }
    // Lost events show up as gaps when the next one arrives; whatever is
    // missing at the end is fetched as after a reconnect.
    await settle(() => tabs.every(({ s }) => s.pending === 0))
    await Promise.all(tabs.map(({ s }) => s.pull()))
    await settle(() => tabs.every(({ s }) => s.pending === 0 && s.synced === server.version))
    for (const { s, view } of tabs) {
      expect(s.pending).toBe(0)
      expect(view.state.doc.toString()).toBe(server.text)
      expect(s.content).toBe(server.text)
    }
    expect(server.version).toBeGreaterThanOrEqual(25)
  }, 20000)

  it('ticks tasks through the editor document', async () => {
    Object.assign(server, { doc: 'd1', text: '- [ ] seeds\n- [x] water', version: 0, updates: [], dropEvery: 0, sent: 0 })
    const { s, view } = await open('t')
    s.toggleTask(0)
    s.toggleTask(1)
    await settle(() => s.pending === 0 && s.synced === server.version)
    expect(server.text).toBe('- [x] seeds\n- [ ] water')
    expect(view.state.doc.toString()).toBe(server.text)
  })

  it('tells viewers apart from symbolic links', async () => {
    Object.assign(server, { doc: 'd1', text: 'x', version: 0, updates: [], dropEvery: 0, sent: 0 })
    const viewer = new NoteSession('Shared.md', host('v', false))
    await viewer.load()
    expect([viewer.readOnly, viewer.readOnlyReason]).toEqual([true, 'viewer'])
    const editor = new NoteSession('Shared.md', host('e'))
    await editor.load()
    expect([editor.readOnly, editor.readOnlyReason]).toEqual([false, null])
  })

  it('brings local changes back when the server lost the document', async () => {
    Object.assign(server, { doc: 'd1', text: 'one', version: 0, updates: [], dropEvery: 0, sent: 0, recovered: null })
    const { s, view } = await open('r')
    // The server restarts (a new document) while this tab is typing.
    server.doc = 'd2'
    view.dispatch({ changes: { from: 3, insert: ' two' }, userEvent: 'input' })
    await settle(() => s.generation > 0)
    expect(server.recovered).toEqual({ doc: 'd1', base: 'one', mine: 'one two' })
    expect(s.doc).toBe('d2')
    expect(s.content).toBe('one two')
    expect(s.pending).toBe(0)
  })

  it('shows the copy kept on this device while offline, then the live note', async () => {
    Object.assign(server, { doc: 'd1', text: 'live text', version: 0, updates: [], dropEvery: 0, sent: 0 })
    let online = false
    const kept: string[] = []
    const s = new NoteSession(
      'Shared.md',
      host('o', true, {
        // Offline the stream never comes.
        stream: () => new Promise((resolve) => online && resolve('o')),
        whenOffline: () => (online ? new Promise(() => {}) : Promise.resolve()),
        kept: async () => ({ content: 'kept text', readOnly: false, at: new Date(2026, 11, 3) }),
        keep: (_p, content) => kept.push(content),
      }),
    )
    await s.load()
    expect([s.status, s.content, s.readOnly, s.readOnlyReason]).toEqual(['ready', 'kept text', true, 'offline'])
    expect(s.offlineCopy).toEqual(new Date(2026, 11, 3))
    online = true
    await s.revalidate()
    expect([s.status, s.content, s.readOnly, s.offlineCopy]).toEqual(['ready', 'live text', false, null])
    expect(s.generation).toBe(1)
    expect(kept).toEqual(['live text'])
  })

  it('says when a note is not kept on this device', async () => {
    const s = new NoteSession('Other.md', host('n', true, { whenOffline: () => Promise.resolve(), stream: () => new Promise(() => {}) }))
    await s.load()
    expect(s.status).toBe('offline')
  })
  describe('a daily note nobody has written yet', () => {
    const files: string[] = []
    const type = (view: FakeView, text: string) => view.dispatch({ changes: { from: view.state.doc.length, insert: text }, userEvent: 'input' })
    async function draft(create: (content: string) => boolean, start = '# Today\n') {
      files.length = 0
      Object.assign(server, { doc: 'd1', text: '', version: 0, updates: [], dropEvery: 0, sent: 0, recovered: null, missing: true })
      const s = new NoteSession(
        'Journal/2026-12-24.md',
        host('d', true, {
          draft: async () => start,
          create: async (_p, content) => {
            await new Promise((r) => setTimeout(r, 20))
            server.missing = false
            const made = create(content)
            if (made) {
              files.push(content)
              server.text = content
            }
            return made
          },
        }),
      )
      await s.load()
      const view = new FakeView(s.content, s.startVersion, s.clientID)
      const v = view as unknown as EditorView
      view.onChange = () => s.changed(v)
      s.attach(v)
      server.listeners.set('d', (e) => s.receive(e))
      return { s, view, v }
    }

    it('opens as a page and creates nothing by being looked at', async () => {
      const { s } = await draft(() => true)
      expect([s.status, s.draft, s.content]).toEqual(['ready', true, '# Today\n'])
      await s.push(true)
      await s.flush()
      await s.revalidate()
      expect(files).toEqual([])
      expect(s.draft).toBe(true)
    })

    it('is created with the first change, and typing goes on in the same editor', async () => {
      const { s, view } = await draft(() => true)
      for (const c of 'Watered the beds') {
        type(view, c)
        await new Promise((r) => setTimeout(r, 6))
      }
      await settle(() => !s.draft && s.pending === 0 && s.synced === server.version)
      expect(files).toEqual(['# Today\n'])
      expect(server.text).toBe('# Today\nWatered the beds')
      expect(view.state.doc.toString()).toBe(server.text)
      expect(s.generation).toBe(0)
    })

    it('keeps what was typed when the note is left at once', async () => {
      const { s, view, v } = await draft(() => true)
      type(view, 'Bees')
      const left = s.flush()
      s.detach(v)
      await left
      s.close()
      expect(files).toEqual(['# Today\nBees'])
      expect(server.text).toBe('# Today\nBees')
    })

    it('merges into a note someone else made meanwhile', async () => {
      const { s, view } = await draft(() => {
        server.text = 'theirs'
        return false
      })
      type(view, 'mine')
      await settle(() => !s.draft)
      expect(server.recovered).toEqual({ doc: '', base: '# Today\n', mine: '# Today\nmine' })
      expect(s.generation).toBe(1)
    })

    it('stays missing when it may not be begun', async () => {
      server.missing = true
      const s = new NoteSession('Gone.md', host('g'))
      await s.load()
      expect([s.status, s.draft]).toEqual(['missing', false])
      server.missing = false
    })
  })
})
