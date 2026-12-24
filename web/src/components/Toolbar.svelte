<script lang="ts">
  // The buttons above the columns: the name, the sidebar, back and forward;
  // edit or read the open note and what else can be done with it, and the
  // search that opens, creates and runs everything.
  import { tick } from 'svelte'
  import ContextMenu, { type MenuItem } from './ContextMenu.svelte'
  import Icon from './Icon.svelte'
  import Logo from './Logo.svelte'
  import Wordmark from './Wordmark.svelte'
  import { app } from '../lib/state/app.svelte'
  import { layout } from '../lib/state/layout.svelte'
  import { notifications } from '../lib/state/notifications.svelte'
  import { settings } from '../lib/state/settings.svelte'
  import { router } from '../lib/router.svelte'
  import { saveFile } from '../lib/download'
  import { markdownWithTitle } from '../lib/noteExport'
  import { dailyPath } from '../lib/daily'
  import { displayName } from '../lib/paths'
  import { modKey, strings } from '../lib/strings'

  let { openThreads }: { openThreads: number } = $props()

  const t = strings.toolbar
  /** An editable note is open (not loading, missing, an attachment or a page not begun yet). */
  const note = $derived(router.view === 'soma' && !(layout.phone && layout.places) && app.note?.status === 'ready' && !app.note.draft ? app.note : null)

  const VIEWS = [
    { mode: 'edit', icon: 'pencil' },
    { mode: 'read', icon: 'book' },
  ] as const

  let menu = $state<{ x: number; y: number; items: MenuItem[] } | null>(null)

  function openMenu(e: MouseEvent) {
    const n = note
    if (!n) return
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const items: MenuItem[] = []
    const shown = app.panel
    items.push({ label: shown === 'comments' ? strings.comments.hide : strings.comments.openCount(openThreads), icon: 'comment', action: () => app.togglePanel('comments', shown !== 'comments') })
    items.push({ label: shown === 'details' ? strings.view.hideDetails : strings.view.details, icon: 'list-bullet', action: () => app.togglePanel('details', shown !== 'details') })
    if (app.can.create && !n.readOnly && settings.view === 'edit') {
      items.push({ label: strings.drawing.insert, icon: 'drawing', separator: true, action: () => void app.insertDrawing() })
    }
    items.push({ label: strings.links.open, icon: 'link', separator: true, action: () => (app.linkDialog = n.path) })
    items.push({ label: strings.history.open, icon: 'history', action: () => (app.historyOpen = true) })
    items.push({ label: strings.exportNote.markdown, icon: 'download', separator: true, action: () => downloadMarkdown() })
    items.push({ label: strings.exportNote.print, icon: 'note', action: () => void printNote() })
    // On a daily note: the existing ones before and after it, and today's.
    if (app.dailyDay) {
      const prev = app.adjacentDaily(-1)
      const next = app.adjacentDaily(1)
      const daily: MenuItem[] = []
      if (prev) daily.push({ label: strings.daily.goTo(strings.daily.previous, displayName(prev)), icon: 'chevron-left', action: () => void app.navigate(prev) })
      if (next) daily.push({ label: strings.daily.goTo(strings.daily.next, displayName(next)), icon: 'chevron', action: () => void app.navigate(next) })
      if (n.path !== dailyPath(app.somaSettings, new Date())) daily.push({ label: strings.daily.today, icon: 'calendar', action: () => void app.openDaily() })
      if (daily[0]) daily[0].separator = true
      items.push(...daily)
    }
    menu = { x: r.right - 240, y: r.bottom + 6, items }
  }

  function downloadMarkdown() {
    const n = app.note
    if (!n) return
    const title = displayName(n.path)
    saveFile(new Blob([markdownWithTitle(title, n.content)], { type: 'text/markdown;charset=utf-8' }), `${title}.md`)
  }

  /** Prints the reading view (title, text, drawings); the browser saves it as PDF. */
  async function printNote() {
    const n = app.note
    if (!n) return
    const view = settings.view
    const title = document.title
    settings.view = 'read'
    // The PDF is named after the page title.
    document.title = displayName(n.path)
    await tick()
    // Drawings and code colors are drawn after the text.
    await new Promise((r) => setTimeout(r, 500))
    window.print()
    document.title = title
    settings.view = view
  }
</script>

<header class="toolbar">
  <div class="group start">
    <button type="button" class="home" aria-label={t.home} title={t.home} onclick={() => void app.navigate(null)}>
      <Logo size={21} />
      <Wordmark />
    </button>
    <button
      type="button"
      class="tool"
      aria-pressed={layout.places}
      aria-label={notifications.unread ? `${t.places}, ${strings.notifications.openUnread(notifications.unread)}` : t.places}
      title={layout.places ? t.hidePlaces : t.places}
      onclick={() => layout.showPlaces(!layout.places)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4.5" width="18" height="15" rx="3.5" /><path d="M9.5 4.5v15" /></svg>
      {#if notifications.unread && !layout.places}<span class="dot" aria-hidden="true"></span>{/if}
    </button>
  </div>
  <div class="group walk">
    <button type="button" class="tool" disabled={!layout.covered && !router.canBack} aria-label={t.back} title={t.back} onclick={() => (layout.covered ? layout.opened() : router.walk(router.at - 1))}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5-7 7 7 7" /></svg>
    </button>
    <button type="button" class="tool ahead" disabled={!router.canForward} aria-label={t.forward} title={t.forward} onclick={() => router.walk(router.at + 1)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 5 7 7-7 7" /></svg>
    </button>
  </div>
  <div class="group end">
    <!-- Notes you can't change only have the reading view (lib/view.ts). -->
    {#if note && !note.readOnly}
      <div class="views" role="group" aria-label={strings.view.label}>
        {#each VIEWS as v (v.mode)}
          <button type="button" aria-pressed={settings.view === v.mode} aria-label={strings.view[v.mode]} title={`${strings.view[v.mode]} (${modKey}E)`} onclick={() => (settings.view = v.mode)}>
            <Icon name={v.icon} size={17} />
          </button>
        {/each}
      </div>
    {/if}
    {#if note}
      <button type="button" class="tool" aria-haspopup="menu" aria-expanded={menu !== null} aria-label={openThreads ? `${t.note}, ${strings.comments.openCount(openThreads)}` : t.note} title={t.note} onclick={openMenu}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path class="dots" d="M8 12h.01M12 12h.01M16 12h.01" /></svg>
        {#if openThreads}<span class="dot" aria-hidden="true"></span>{/if}
      </button>
    {/if}
    <button type="button" class="tool" aria-label={t.search} title={t.search} aria-haspopup="dialog" onclick={() => (app.switcherOpen = true)}>
      <Icon name="search" size={19} />
    </button>
  </div>
</header>

{#if menu}
  <ContextMenu x={menu.x} y={menu.y} items={menu.items} onclose={() => (menu = null)} />
{/if}

<style>
  .toolbar {
    display: flex;
    position: relative;
    z-index: 10;
    grid-row: 1;
    grid-column: 1 / -1;
    align-items: center;
    height: var(--toolbar-height);
    padding: 0 14px;
    pointer-events: none;
  }
  .group {
    display: flex;
    align-items: center;
    gap: 2px;
    pointer-events: auto;
  }
  .walk {
    margin-left: 2px;
  }
  .home {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 34px;
    padding: 0 8px 0 6px;
    border: 0;
    border-radius: var(--pill);
    background: transparent;
    color: var(--text);
    cursor: pointer;
  }
  .home:hover {
    background: var(--bg-hover);
  }
  /* The sidebar's button stays in its place, open or not, so it never moves
     away from under the mouse; the way back stands over the columns. */
  .start {
    justify-content: space-between;
    width: calc(var(--sidebar-width) - 46px);
  }
  :global(.docked) > .toolbar .walk {
    margin-left: 46px;
  }
  .end {
    margin-left: auto;
  }
  .views {
    display: flex;
    margin-right: 6px;
    padding: 2px;
    border-radius: var(--pill);
    background: var(--bg-hover);
  }
  .views button {
    display: grid;
    place-items: center;
    width: 36px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: var(--pill);
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
  }
  .views button:hover {
    color: var(--text);
  }
  .views button[aria-pressed='true'] {
    background: var(--bg);
    color: var(--accent);
    box-shadow: 0 0 0 1px var(--line);
  }
  .tool {
    position: relative;
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    padding: 0;
    border: 0;
    border-radius: var(--pill);
    background: transparent;
    color: var(--text);
    cursor: pointer;
  }
  .tool:hover:not(:disabled),
  .tool[aria-pressed='true'],
  .tool[aria-expanded='true'] {
    background: var(--bg-hover);
  }
  .tool:disabled {
    color: var(--line-strong);
    cursor: default;
  }
  svg {
    width: 19px;
    height: 19px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .dots {
    stroke-width: 2;
  }
  .dot {
    position: absolute;
    top: 5px;
    right: 5px;
    width: 7px;
    height: 7px;
    border: 1.5px solid var(--bg-raised);
    border-radius: 50%;
    background: var(--accent);
    box-sizing: content-box;
  }

  /* With room for three columns the buttons sit on them, without a bar. */
  :global(.over) > .toolbar {
    position: absolute;
    top: 0;
    right: 0;
    left: 0;
  }

  /* Phones: the way on is a swipe away, and the name makes room beside a note. */
  @media (max-width: 760px) {
    .toolbar {
      padding: 0 10px;
    }
    .tool.ahead {
      display: none;
    }
    .start {
      width: auto;
    }
    .home {
      padding: 0 4px;
    }
    .views {
      margin-right: 2px;
    }
    .views button {
      width: 32px;
    }
  }
  @media (max-width: 379px) {
    .toolbar:has(.views) .home :global(.wordmark) {
      display: none;
    }
  }
</style>
