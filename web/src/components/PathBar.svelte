<script lang="ts">
  // Where the open note is: its soma, its folders, its name. On the right how
  // the note stands.
  import StatusBar from './StatusBar.svelte'
  import { app } from '../lib/state/app.svelte'
  import { router } from '../lib/router.svelte'
  import { drawingTitle, isDrawingPath } from '../lib/drawing/paths'
  import { dirname, displayName } from '../lib/paths'
  import { strings } from '../lib/strings'

  const parts = $derived.by((): string[] => {
    if (router.view === 'admin') return [strings.admin.title, strings.admin.tabs[router.adminTab] ?? '']
    if (router.view === 'tutorials') return [strings.tutorials.title]
    const soma = app.somas.find((s) => s.id === app.somaId)?.name ?? ''
    if (router.view !== 'soma') return [soma, strings[router.view].title]
    const path = app.note?.path
    if (!path) return [soma]
    return [soma, ...dirname(path).split('/'), isDrawingPath(path) ? drawingTitle(path) : displayName(path)]
  })
  const places = $derived(parts.filter(Boolean))
</script>

<footer class="pathbar">
  <nav aria-label={strings.flow.place}>
    <ol>
      {#each places as name, k (k)}
        <li aria-current={k === places.length - 1 ? 'page' : undefined}><span>{name}</span></li>
      {/each}
    </ol>
  </nav>
  {#if app.note?.status === 'ready' && router.view === 'soma'}
    <StatusBar session={app.note} />
  {/if}
</footer>

<style>
  .pathbar {
    display: flex;
    grid-row: 3;
    grid-column: 2;
    align-items: center;
    gap: var(--space-6);
    box-sizing: border-box;
    height: var(--foot);
    padding: 0 var(--space-6);
    border-top: 1px solid var(--line);
    background: color-mix(in srgb, var(--bg-side) 70%, transparent);
    font-size: 12.5px;
  }
  nav {
    flex: 1;
    min-width: 0;
  }
  ol {
    display: flex;
    align-items: center;
    margin: 0;
    padding: 0;
    overflow: hidden;
    list-style: none;
  }
  li {
    display: flex;
    flex: 0 1 auto;
    align-items: center;
    min-width: 0;
  }
  li:last-child {
    flex-shrink: 0.2;
  }
  li + li::before {
    flex: none;
    margin: 0 7px;
    color: var(--text-faint);
    content: '/';
  }
  span {
    overflow: hidden;
    color: var(--text-muted);
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  li[aria-current] span {
    color: var(--text);
    font-weight: 600;
  }
</style>
