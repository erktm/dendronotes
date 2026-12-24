// What flows through the open note: the notes with synapses to it
// and the notes its own synapses lead to. For a drawing: the notes
// that show it.

import { backlinks, graph } from '../api/soma'
import { isDrawingPath } from '../drawing/paths'
import { displayName, isNote } from '../paths'
import { parseSynapses, synapseLabel } from '../synapses'
import { app } from './app.svelte'

export interface Source {
  path: string
  /** The line of its first synapse to the note (-1: unknown). */
  line: number
  context: string
}

export interface Destination {
  /** Its path, or "?name" for a note that does not exist yet. */
  key: string
  label: string
  target: string
  markdown: boolean
  /** Its path; null when the note does not exist yet. */
  resolved: string | null
  /** Where its synapses end in the text. */
  ends: number[]
  /** Being typed: chosen in the list of suggestions, not in the text yet. */
  pending: boolean
}

/** The key of the note a synapse leads to. */
export const destinationKey = (resolved: string | null, target: string): string => resolved ?? `?${target.toLowerCase()}`

class Flow {
  /** The sources of the notes asked for last: the open one, and the one that opens next. */
  private found = $state.raw<{ path: string; list: Source[] }[]>([])
  /** What leads to the open note; null while loading. */
  incoming = $derived(this.found.find((f) => f.path === app.note?.path)?.list ?? null)

  /** One entry per note the open one leads to, in the order of the text. */
  outgoing = $derived.by((): Destination[] => {
    const note = app.note
    if (!note || !isNote(note.path)) return []
    const typing = note.suggestion
    const out = new Map<string, Destination>()
    const add = (d: Omit<Destination, 'ends'>, end: number) => {
      const known = out.get(d.key)
      if (known) known.ends.push(end)
      else out.set(d.key, { ...d, ends: [end] })
    }
    let placed = !typing
    const suggest = () => {
      placed = true
      if (typing) add({ key: typing.path, label: displayName(typing.path), target: typing.path, markdown: false, resolved: typing.path, pending: true }, typing.pos)
    }
    for (const ref of parseSynapses(note.content)) {
      if (!placed && typing!.pos <= ref.to) {
        suggest()
        // The half-typed synapse itself names no note yet.
        if (typing!.pos >= ref.from) continue
      }
      const resolved = app.resolveSynapse(ref.target, ref.markdown, note.path)
      add(
        {
          key: destinationKey(resolved, ref.target),
          label: resolved ? displayName(resolved) : synapseLabel({ target: ref.target }),
          target: ref.target,
          markdown: ref.markdown,
          resolved,
          pending: false,
        },
        ref.to,
      )
    }
    if (!placed) suggest()
    return [...out.values()]
  })

  /** Whether the sources of this note are known. */
  isFor(path: string): boolean {
    return this.found.some((f) => f.path === path)
  }

  async load(path: string, signal: AbortSignal): Promise<void> {
    const keep = (list: Source[]) => (this.found = [{ path, list }, ...this.found.filter((f) => f.path !== path)].slice(0, 2))
    try {
      let found: Source[]
      if (isDrawingPath(path)) {
        const g = await graph(signal)
        const from = new Set((g.embeds ?? []).filter((e) => e.target === path).map((e) => e.source))
        found = [...from].sort().map((p) => ({ path: p, line: -1, context: '' }))
      } else {
        found = (await backlinks(path, signal)).map((b) => ({ path: b.path, line: b.synapses[0]?.line ?? -1, context: b.synapses[0]?.context ?? '' }))
      }
      if (!signal.aborted) keep(found)
    } catch {
      if (!signal.aborted) keep([])
    }
  }

  clear(): void {
    this.found = []
  }
}

export const flow = new Flow()
