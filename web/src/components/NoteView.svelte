<script lang="ts">
  import EmptyState from './EmptyState.svelte'
  import Icon from './Icon.svelte'
  import Editor from './Editor.svelte'
  import ReadingView from './ReadingView.svelte'
  import AttachmentView from './AttachmentView.svelte'
  import { app } from '../lib/state/app.svelte'
  import { isDrawingPath } from '../lib/drawing/paths'
  import type { NoteSession } from '../lib/state/note.svelte'
  import { settings } from '../lib/state/settings.svelte'
  import { viewOf } from '../lib/view'
  import { displayName, isNote } from '../lib/paths'
  import { strings } from '../lib/strings'
  import { stamp } from '../lib/time'

  let { session }: { session: NoteSession } = $props()
</script>

{#if session.status === 'loading'}
  <p class="loading">{strings.note.loading}</p>
{:else if session.status === 'missing'}
  <EmptyState title={strings.note.notFoundTitle} text={strings.note.notFoundText(displayName(session.path))} />
{:else if session.status === 'unsupported' && isDrawingPath(session.path)}
  <!-- The editor loads when a drawing opens. -->
  {#await import('./DrawingEditor.svelte')}
    <p class="loading">{strings.drawing.loading}</p>
  {:then { default: DrawingEditor }}
    {#key session.path}
      <DrawingEditor path={session.path} readonly={!app.can.write} ondone={() => app.closeDrawing(session.path)} />
    {/key}
  {/await}
{:else if session.status === 'unsupported' && !isNote(session.path)}
  <AttachmentView path={session.path} />
{:else if session.status === 'unsupported'}
  <EmptyState title={strings.note.unsupportedTitle} text={strings.note.unsupportedText} />
{:else if session.status === 'too-large'}
  <EmptyState title={strings.note.tooLargeTitle} text={strings.note.tooLargeText} />
{:else if session.status === 'offline'}
  <EmptyState title={strings.note.offlineTitle} text={strings.note.offlineText(displayName(session.path))} />
{:else if session.status === 'error'}
  <EmptyState title={strings.note.errorTitle} text={strings.note.errorText}>
    <button type="button" class="button" onclick={() => void session.load()}>{strings.note.retry}</button>
  </EmptyState>
{:else}
  <div class="note">
    <!-- Viewers see "Read-only" in the header; only symbolic links get an explanation. -->
    {#if session.offlineCopy}
      <div class="banner offline" role="status">
        <Icon name="offline" size={17} />
        <p>{strings.note.offlineCopy(stamp(session.offlineCopy.toISOString()))}</p>
      </div>
    {:else if session.readOnlyReason === 'file'}
      <div class="banner">
        <Icon name="lock" size={17} />
        <p>{strings.note.readOnly}</p>
      </div>
    {/if}
    {#if viewOf(session) === 'read'}
      <div class="scroll"><ReadingView {session} /></div>
    {/if}
    <!-- The editor holds the live document, so it stays open while reading. -->
    <div class="edit" hidden={viewOf(session) === 'read'}>
      {#key session.generation}
        <Editor {session} visible={viewOf(session) !== 'read'} />
      {/key}
    </div>
  </div>
  {#if app.large}
    {#await import('./DrawingLightbox.svelte') then { default: DrawingLightbox }}
      <DrawingLightbox path={app.large} />
    {/await}
  {/if}
{/if}

<style>
  /* Only what takes a while says so. */
  .loading {
    padding: var(--space-8);
    color: var(--text-faint);
    text-align: center;
    animation: late 0.2s 0.3s backwards;
  }
  @keyframes late {
    from {
      opacity: 0;
    }
  }
  .note {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }
  .edit {
    flex: 1;
    min-height: 0;
  }
  .scroll {
    flex: 1;
    min-height: 0;
    overflow: auto;
  }
  .banner {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-6);
    border-bottom: 1px solid var(--line);
    background: var(--bg-sunken);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
  .banner p {
    flex: 1;
  }
  .banner.offline {
    background: var(--warn-soft);
    color: var(--warn-text);
  }
  .button {
    height: 30px;
    padding: 0 var(--space-3);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--bg-raised);
    font-size: var(--text-sm);
    font-weight: 550;
    cursor: pointer;
  }
  @media (max-width: 760px) {
    .banner {
      padding: var(--space-3) var(--space-4);
    }
  }
</style>
