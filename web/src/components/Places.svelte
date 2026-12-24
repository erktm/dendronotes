<script lang="ts">
  // Files and places: the soma, the ways to its tasks, calendar and graph,
  // its files, and at the bottom what belongs to the app and the account.
  import { onMount } from 'svelte'
  import FileTree from './FileTree.svelte'
  import SearchPanel from './SearchPanel.svelte'
  import SomaSwitcher from './SomaSwitcher.svelte'
  import NotificationBell from './NotificationBell.svelte'
  import ProfileMenu from './ProfileMenu.svelte'
  import Icon from './Icon.svelte'
  import StatusChip from './StatusChip.svelte'
  import ContextMenu, { type MenuItem } from './ContextMenu.svelte'
  import { app } from '../lib/state/app.svelte'
  import { layout } from '../lib/state/layout.svelte'
  import { live } from '../lib/state/live.svelte'
  import { tasksStore } from '../lib/state/tasks.svelte'
  import { router } from '../lib/router.svelte'
  import { checkReady, type ServerState } from '../lib/api/health'
  import { dirname, displayName } from '../lib/paths'
  import { UPLOAD_EXTENSIONS } from '../lib/files'
  import { SORT_MODES } from '../lib/tree'
  import { templateLabel } from '../lib/daily'
  import { strings } from '../lib/strings'

  let serverState = $state<ServerState>('checking')

  onMount(() => {
    const ctrl = new AbortController()
    const poll = async () => {
      serverState = await checkReady(ctrl.signal)
    }
    void poll()
    const timer = window.setInterval(poll, 15_000)
    return () => {
      ctrl.abort()
      window.clearInterval(timer)
    }
  })

  // The live stream knows first when the connection drops; /readyz tells
  // whether the server can work (soma reachable, index built).
  const shownState = $derived.by((): ServerState => {
    if (live.state === 'live') return serverState === 'unavailable' ? 'unavailable' : 'ready'
    if (live.state === 'connecting') return 'checking'
    return serverState === 'ready' ? 'checking' : serverState
  })

  let picker: HTMLInputElement | undefined = $state()

  // New entries go next to the open note.
  const targetFolder = () => (app.note ? dirname(app.note.path) : '')

  function go(open: () => void) {
    open()
    layout.opened()
  }

  let menu = $state<{ x: number; y: number; items: MenuItem[] } | null>(null)

  // The bin deletes what is chosen in the tree, or else the open entry.
  const doomed = $derived(
    app.selected.size ? [...app.selected] : app.note && !app.note.draft && app.note.status !== 'missing' && router.view === 'soma' ? [app.note.path] : [],
  )
  const deleteLabel = $derived(
    doomed.length > 1 ? strings.tree.deleteMany(doomed.length) : doomed[0] ? strings.tree.deleteOpen(displayName(doomed[0])) : strings.tree.deleteNothing,
  )

  // How this person sorts the tree; sorting by hand shows the shared order.
  function openSortMenu(e: MouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    menu = {
      x: r.left,
      y: r.bottom + 4,
      items: SORT_MODES.map((m) => ({
        label: strings.tree.sortModes[m]!,
        icon: 'check' as const,
        checked: app.sortMode === m,
        action: () => app.setSort(m),
      })),
    }
  }

  // The arrow next to "New note" offers the other kinds.
  function openNewMenu(e: MouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    menu = {
      x: r.left,
      y: r.bottom + 4,
      items: [
        ...(app.templates.length
          ? [{ label: strings.tree.newFromTemplate, icon: 'template' as const, action: () => openTemplateMenu(r) }]
          : []),
        { label: strings.tree.newDrawing, icon: 'drawing', action: () => app.startCreate('new-drawing', targetFolder()) },
        { label: strings.tree.newFolder, icon: 'folder-plus', action: () => app.startCreate('new-folder', targetFolder()) },
        { label: strings.files.upload, icon: 'upload', action: () => picker?.click() },
        { label: strings.daily.today, icon: 'calendar', separator: true, action: () => void app.openDaily() },
      ],
    }
  }

  /** The templates a new note next to the open one can start from. */
  function openTemplateMenu(r: DOMRect) {
    const folder = targetFolder()
    menu = {
      x: r.left,
      y: r.bottom + 4,
      items: app.templates.map((t) => ({
        label: templateLabel(app.somaSettings, t),
        icon: 'template' as const,
        action: () => app.startCreate('new-note', folder, t),
      })),
    }
  }
</script>

<nav class="places" aria-label={strings.nav.main}>
  <div class="list" class:searching={app.sidebarView === 'search'}>
    <SomaSwitcher />

    {#if app.sidebarView === 'search'}
      <SearchPanel />
    {:else}
      {#if app.somaId}
        <div class="rows">
          {#if app.can.create}
            <div class="split">
              <button type="button" class="r" onclick={() => app.startCreate('new-note', targetFolder())}><span class="r-name">{strings.tree.newNote}</span></button>
              <button type="button" class="aside" aria-label={strings.tree.newMenu} title={strings.tree.newMenu} aria-haspopup="menu" onclick={openNewMenu}>
                <Icon name="chevron-down" size={14} />
              </button>
            </div>
            <input
              bind:this={picker}
              class="picker"
              type="file"
              multiple
              accept={UPLOAD_EXTENSIONS.join(',')}
              tabindex="-1"
              aria-hidden="true"
              onchange={() => {
                const files = [...(picker?.files ?? [])]
                if (picker) picker.value = ''
                if (files.length) void app.uploadInto(files, targetFolder())
              }}
            />
          {/if}
          {#if app.somaSettings.tasks}
            <button type="button" class="r" class:on={router.view === 'tasks'} aria-current={router.view === 'tasks' ? 'page' : undefined} onclick={() => go(() => router.goTasks())}>
              <span class="r-name">{strings.tasks.title}</span>
              {#if tasksStore.overdue}<span class="r-note late">{strings.tasks.overdueShort(tasksStore.overdue)}</span>{/if}
            </button>
          {/if}
          {#if app.somaSettings.calendar}
            <button type="button" class="r" class:on={router.view === 'calendar'} aria-current={router.view === 'calendar' ? 'page' : undefined} onclick={() => go(() => router.goCalendar())}>
              <span class="r-name">{strings.calendar.title}</span>
            </button>
          {/if}
          <button type="button" class="r" class:on={router.graph} aria-current={router.graph ? 'page' : undefined} onclick={() => go(() => router.goGraph())}>
            <span class="r-name">{strings.graph.title}</span>
          </button>
        </div>
        <div class="files">
          <h2 class="io">{strings.nav.filesLabel}</h2>
          <button type="button" class="aside" aria-label={strings.tree.sortBy} title={strings.tree.sortBy} aria-haspopup="menu" onclick={openSortMenu}>
            <Icon name="sort" size={15} />
          </button>
          {#if app.can.organize}
            <button type="button" class="aside" disabled={!doomed.length} aria-label={deleteLabel} title={deleteLabel} onclick={() => void app.removeMany(doomed)}>
              <Icon name="trash" size={15} />
            </button>
          {/if}
        </div>
      {/if}
      <FileTree />
    {/if}
  </div>

  <div class="low">
    {#if shownState !== 'ready'}<div class="state"><StatusChip state={shownState} /></div>{/if}
    <div class="me">
      <ProfileMenu />
      <NotificationBell />
      <div class="tools">
        {#if app.isAdmin}
          <button type="button" class="tool" class:on={router.view === 'admin'} aria-current={router.view === 'admin' ? 'page' : undefined} aria-label={strings.admin.title} title={strings.admin.title} onclick={() => go(() => router.goAdmin())}>
            <Icon name="admin" size={18} />
          </button>
        {/if}
        {#if app.tutorials}
          <button type="button" class="tool" class:on={router.view === 'tutorials'} aria-current={router.view === 'tutorials' ? 'page' : undefined} aria-label={strings.tutorials.title} title={strings.tutorials.title} onclick={() => go(() => router.goTutorials())}>
            <Icon name="book" size={18} />
          </button>
        {/if}
        <button type="button" class="tool" aria-label={strings.nav.settings} title={strings.settings.open} onclick={() => (app.settingsOpen = true)}>
          <Icon name="gear" size={18} />
        </button>
      </div>
    </div>
  </div>
</nav>

{#if menu}
  <ContextMenu x={menu.x} y={menu.y} items={menu.items} onclose={() => (menu = null)} />
{/if}

<style>
  .places {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }
  .list {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }
  /* On phones all of the list scrolls at once, not only the files. */
  @media (max-width: 760px) {
    .list:not(.searching) {
      display: block;
      overflow-y: auto;
      overscroll-behavior-y: contain;
    }
  }
  /* In a low window (a phone held sideways) the places below go along. */
  @media (min-width: 761px) and (max-height: 640px) {
    .places:not(:has(.searching)) {
      display: block;
      overflow-y: auto;
      overscroll-behavior-y: contain;
    }
  }
  /* Fingers need larger rows, also on tablets. */
  @media (pointer: coarse) {
    .places {
      --row: 40px;
      --row-text: 16px;
    }
  }
  .split,
  .files {
    display: flex;
    flex: none;
    align-items: center;
  }
  .split .r {
    flex: 1;
    min-width: 0;
  }
  .files {
    margin-top: 12px;
    padding: 12px 14px 4px 0;
  }
  .files .io {
    flex: 1;
    padding-top: 0;
    padding-bottom: 0;
  }
  .aside {
    display: grid;
    flex: none;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: var(--text-faint);
    cursor: pointer;
  }
  .split .aside {
    margin-right: 14px;
  }
  .aside:disabled {
    color: var(--line-strong);
    cursor: default;
  }
  .aside:hover:not(:disabled) {
    background: var(--bg-hover);
    color: var(--text);
  }
  .picker {
    display: none;
  }
  /* One line below the files: the account, and the places of the app as icons. */
  .low {
    flex: none;
  }
  .state {
    padding: 4px 24px 8px;
  }
  .me {
    display: flex;
    box-sizing: border-box;
    align-items: center;
    gap: 6px;
    height: var(--foot);
    padding: 0 12px 0 16px;
    border-top: 1px solid var(--line);
  }
  .tools {
    display: flex;
    gap: 2px;
    margin-left: auto;
  }
  .tool {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
  }
  .tool:hover,
  .tool.on {
    background: var(--bg-hover);
    color: var(--text);
  }
  /* As large as the rows, their pictures where they were. */
  @media (max-width: 760px), (pointer: coarse) {
    .aside {
      width: 40px;
      height: 40px;
    }
    .split .aside {
      margin-right: 8px;
    }
    .files {
      padding-right: 8px;
      padding-bottom: 0;
    }
    .tool {
      width: 40px;
      height: 40px;
    }
    .me {
      padding-right: 8px;
    }
  }
</style>
