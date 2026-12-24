// The graph's data and what is chosen in it, shared by its three columns:
// the folders on the left, the graph in the middle and the connections of
// the chosen note on the right.

import type { GraphData, GraphNode } from '../api/soma'

/** The top folder an entry lies in ('' directly in the soma). */
export const topFolder = (path: string): string => (path.includes('/') ? path.slice(0, path.indexOf('/')) : '')

class GraphState {
  data = $state.raw<GraphData | null>(null)
  /** The folder shown strongly, the rest faintly; null for all. */
  folder = $state<string | null>(null)
  /** The chosen note or drawing. */
  picked = $state<string | null>(null)

  notes = $derived((this.data?.nodes ?? []).filter((n) => !n.missing && n.kind !== 'drawing'))
  folders = $derived.by(() => {
    const count = new Map<string, number>()
    for (const n of this.notes) count.set(topFolder(n.id), (count.get(topFolder(n.id)) ?? 0) + 1)
    return [...count].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
  })
  node = $derived(this.data?.nodes.find((n) => n.id === this.picked) ?? null)

  private near(from: 'source' | 'target', to: 'source' | 'target'): GraphNode[] {
    const d = this.data
    if (!d || !this.picked) return []
    const ids = new Set([...d.edges, ...(d.embeds ?? [])].filter((e) => e[from] === this.picked).map((e) => e[to]))
    return d.nodes.filter((n) => ids.has(n.id))
  }
  leadsHere = $derived(this.near('target', 'source'))
  leadsTo = $derived(this.near('source', 'target'))
}

export const graphView = new GraphState()
