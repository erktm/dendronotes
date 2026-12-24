<script lang="ts">
  // How the open note stands: who else is in it, whether it is saved, where
  // the cursor is and how long it is. Sits at the end of the path bar.
  import Peers from './Peers.svelte'
  import type { NoteSession } from '../lib/state/note.svelte'
  import { viewOf } from '../lib/view'
  import { editorStatus } from '../lib/state/status.svelte'
  import { strings } from '../lib/strings'
  import { countWords } from '../lib/words'

  let { session }: { session: NoteSession } = $props()

  const words = $derived(countWords(session.content))
  const editing = $derived(viewOf(session) !== 'read')

  const save = $derived.by(() => {
    const n = session
    if (n.offlineCopy) return { kind: 'warn', label: strings.saveState.offlineCopy }
    if (n.readOnly) return { kind: 'muted', label: strings.saveState.readOnly }
    if (n.draft && n.pending === 0) return { kind: 'muted', label: strings.saveState.draft }
    if (n.failed) return { kind: 'err', label: strings.saveState.failed }
    if (n.offline && n.unsaved) return { kind: 'warn', label: strings.saveState.offline }
    if (n.unsaved) return { kind: 'muted', label: strings.saveState.saving }
    return { kind: 'ok', label: strings.saveState.saved }
  })
</script>

<div class="statusbar">
  <Peers peers={session.peers} />
  {#if editing && editorStatus.vimMode}
    <span class="vim">{editorStatus.vimMode.toUpperCase()}</span>
  {/if}
  {#if editing}
    <span class="detail">{strings.editor.lineCol(editorStatus.line, editorStatus.col)}</span>
  {/if}
  <span class="detail">{strings.editor.words(words)}</span>
  <span class="save {save.kind}" role="status">{save.label}</span>
</div>

<style>
  .statusbar {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--space-4);
    color: var(--text-faint);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .save.warn {
    color: var(--warn-text);
    font-weight: 600;
  }
  .save.err {
    color: var(--err);
    font-weight: 600;
  }
  .vim {
    padding: 1px 6px;
    border-radius: 4px;
    background: var(--accent);
    color: var(--on-accent);
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 600;
  }
  @media (max-width: 760px) {
    .detail,
    .save.ok {
      display: none;
    }
  }
</style>
