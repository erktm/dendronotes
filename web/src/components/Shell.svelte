<script lang="ts">
  // The app: a toolbar, the sidebar with the files and places, three columns
  // and the path walked. The middle column holds the open view; the left one
  // what leads to it, the right one where it leads. components/Wires.svelte
  // draws the lines between them. Without room for three the left column
  // carries both lists, and a phone shows one column at a time.
  import { untrack } from 'svelte'
  import LinkDialog from './LinkDialog.svelte'
  import Toolbar from './Toolbar.svelte'
  import Places from './Places.svelte'
  import Incoming from './Incoming.svelte'
  import Outgoing from './Outgoing.svelte'
  import Wires from './Wires.svelte'
  import PathBar from './PathBar.svelte'
  import Capsule from './Capsule.svelte'
  import NoteView from './NoteView.svelte'
  import DetailsPanel from './DetailsPanel.svelte'
  import PromptDialog from './PromptDialog.svelte'
  import ProfileDialog from './ProfileDialog.svelte'
  import ShareDialog from './ShareDialog.svelte'
  import TrashDialog from './TrashDialog.svelte'
  import HistoryDialog from './HistoryDialog.svelte'
  import CommentsPanel from './CommentsPanel.svelte'
  import Icon from './Icon.svelte'
  import { comments } from '../lib/state/comments.svelte'
  import { live } from '../lib/state/live.svelte'
  import { tasksStore } from '../lib/state/tasks.svelte'
  import { flow, destinationKey } from '../lib/state/flow.svelte'
  import type { NoteSession } from '../lib/state/note.svelte'
  import { layout, type Page } from '../lib/state/layout.svelte'
  import EmptyState from './EmptyState.svelte'
  import ConfirmDialog from './ConfirmDialog.svelte'
  import QuickSwitcher from './QuickSwitcher.svelte'
  import SettingsDialog from './SettingsDialog.svelte'
  import { mousePlace } from '../lib/actions'
  import { app } from '../lib/state/app.svelte'
  import { settings } from '../lib/state/settings.svelte'
  import { router } from '../lib/router.svelte'
  import { displayName, isNote } from '../lib/paths'
  import { isDrawingPath } from '../lib/drawing/paths'
  import { editorHeight, editorTitle, readingHeights, readingTitle } from '../lib/noteAnchors'
  import { viewOf } from '../lib/view'
  import { strings } from '../lib/strings'

  let root: HTMLElement | undefined = $state()

  // Follow the URL: first the soma, then the note in it.
  $effect(() => {
    const soma = router.soma
    const path = router.notePath
    const view = router.view
    const link = router.link
    const loaded = app.somasLoaded
    untrack(() => {
      if (!loaded) return
      if (view === 'admin' || view === 'tutorials') {
        // Keep the files and places useful there: open the last soma behind it.
        if (!app.somaId && app.preferredSoma()) app.useSoma(app.preferredSoma())
      } else {
        if (soma && app.somas.some((s) => s.id === soma)) {
          app.useSoma(soma)
        } else if (soma) {
          app.toast(strings.somas.notFound)
          router.goSoma(app.somas[0]?.id ?? '', true)
          return
        } else if (app.somas[0]) {
          router.goSoma(app.somas[0].id, true)
          return
        }
      }
      // An internal link: the server says where the entry is now.
      if (link && app.somaId === soma) {
        void app.followLink(link)
        return
      }
      app.openPath(app.somaId && soma === app.somaId && view === 'soma' ? path : null)
    })
    untrack(() => layout.opened())
  })

  // What is switched off has no page: its address leads to the start of the soma.
  $effect(() => {
    const { view, soma } = router
    if (!app.somasLoaded || !app.somaId || (view !== 'tutorials' && view !== 'tasks' && view !== 'calendar')) return
    const shown = view === 'tutorials' ? app.tutorials : soma !== app.somaId || !app.settingsLoaded || app.somaSettings[view]
    if (shown) return
    untrack(() => {
      const what = strings[view].title
      app.toast(view === 'tutorials' ? strings.nav.offOnServer(what) : strings.nav.offInSoma(what), 'info')
      router.goSoma(app.somaId, true)
    })
  })

  // Remember which folders are open.
  $effect(() => {
    void [...app.expanded]
    untrack(() => app.persistExpanded())
  })

  $effect(() => {
    document.title = strings.app.title(
      router.view !== 'soma' ? strings[router.view].title : app.note ? displayName(app.note.path) : app.soma?.name,
    )
  })

  async function createSoma() {
    const name = await app.prompt({
      title: strings.somas.createTitle,
      text: strings.somas.createText,
      label: strings.somas.nameLabel,
      value: '',
      placeholder: strings.somas.namePlaceholder,
      confirmLabel: strings.somas.createButton,
    })
    if (name) await app.createSoma(name)
  }

  /** Opens the graph, or returns to the last note from it. */
  function toggleGraph() {
    if (router.graph) void app.navigate(app.lastNotePath)
    else router.goGraph()
  }

  // The comments of the open note (also for the mark on the note's menu),
  // again when someone changed them or the connection came back.
  $effect(() => {
    const path = app.note?.draft ? undefined : app.note?.path
    if (!path) {
      comments.clear()
      return
    }
    void live.state
    const changed = live.commentsChanged
    untrack(() => {
      if (changed.path === '' || changed.path === path || comments.path !== path) void comments.load(path)
    })
  })
  // The tasks of the soma (the count in the places, the task overview and the
  // calendar), loaded again a moment after changes.
  $effect(() => {
    void live.version
    const soma = app.somaId
    if (!soma || !(app.somaSettings.tasks || app.somaSettings.calendar)) {
      untrack(() => tasksStore.reset())
      return
    }
    const timer = setTimeout(() => void tasksStore.load(soma), untrack(() => tasksStore.isFor(soma)) ? 400 : 0)
    return () => clearTimeout(timer)
  })

  // After midnight the tasks' statuses move on to the new day.
  $effect(() => {
    void tasksStore.today
    const now = new Date()
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5)
    const timer = setTimeout(() => tasksStore.refreshToday(), next.getTime() - now.getTime())
    return () => clearTimeout(timer)
  })

  const openThreads = $derived(comments.path === app.note?.path ? comments.threads.filter((th) => !th.root.resolvedAt).length : 0)

  // What leads to the open note, again a moment after changes in the soma.
  // For the one that opens next at the same time as its text.
  const next = $derived(app.opening ?? app.note)
  const leadsTo = $derived(next?.draft ? undefined : next?.path)
  $effect(() => {
    const path = leadsTo
    if (!path || !(isNote(path) || isDrawingPath(path))) {
      flow.clear()
      return
    }
    void live.version
    const ctrl = new AbortController()
    // The event stream reports in right after the start; waiting that long asks once, not twice.
    const timer = setTimeout(() => void flow.load(path, ctrl.signal), untrack(() => (flow.isFor(path) ? 400 : app.opening ? 0 : 40)))
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  })

  // --- What the columns show ------------------------------------------------

  /** An editable note is open (not loading, missing or an attachment). */
  const noteReady = $derived(router.view === 'soma' && app.note?.status === 'ready')
  const drawing = $derived(router.view === 'soma' && !!app.note && isDrawingPath(app.note.path))

  /** What leads to the view: null when nothing can (no note is open). */
  const before = $derived(router.view !== 'soma' ? router.view : noteReady || drawing ? 'note' : null)
  /** Where the view leads, or what it shows about the chosen thing. */
  const after = $derived.by(() => {
    if (router.view === 'tasks' || router.view === 'calendar' || router.view === 'graph') return router.view
    if (layout.detail && router.view === 'admin') return 'detail'
    if (!noteReady) return null
    // On a phone they lie over the note: its pages stay what they are.
    return layout.phone ? 'note' : (app.panel ?? 'note')
  })
  /** Comments and headings need a column of their own, also where there is room for two only. */
  const panel = $derived(after === 'comments' || after === 'details' || after === 'detail')

  const three = $derived(layout.wide || layout.phone)
  // A drawing needs the room more than the list of notes that show it.
  const showLeft = $derived(before !== null && (three || !(panel || drawing)))
  const showRight = $derived(after !== null && (three || panel))
  /** The left column carries what belongs on the right, too. */
  const stacked = $derived(!three && !panel && after !== null)

  // --- Lines ----------------------------------------------------------------

  const reading = $derived(!!app.note && noteReady && viewOf(app.note) === 'read')

  /** Where the open note's title is; other views mark theirs. */
  const titleOf = $derived.by(() => {
    const note = app.note
    if (!noteReady || !note || !root) return undefined
    const el = root
    if (reading) return () => readingTitle(el)
    const view = note.editor
    return () => (view ? editorTitle(view) : null)
  })

  /** Where the open note's synapses are in its text. */
  const anchorsOf = $derived.by(() => {
    const note = app.note
    if (!noteReady || !note || !root) return undefined
    const el = root
    if (reading) return () => readingHeights(el, (target, markdown) => destinationKey(app.resolveSynapse(target, markdown, note.path), target))
    const view = note.editor
    const out = flow.outgoing
    return () => new Map(view ? out.map((d) => [d.key, d.ends.map((pos) => editorHeight(view, pos))] as const) : [])
  })

  // --- Phones: one column at a time -------------------------------------------

  const column = (page: Page) => root?.querySelector<HTMLElement>(`:scope > .col-${page}`) ?? null

  let settled: Page | null = null
  $effect(() => {
    const page = layout.page
    const phone = layout.phone
    // A column that comes later moves the others: Safari then stays where it was.
    void showLeft
    void showRight
    if (!phone || !root) {
      settled = null
      return
    }
    const to = column(page)?.offsetLeft
    if (to === undefined) {
      // The comments of a note that still loads get their column in a moment.
      if (app.note?.status !== 'loading') layout.show('main')
      return
    }
    // The columns slide to another page; the open one is put in its place at once.
    if (Math.abs(root.scrollLeft - to) > 2) root.scrollTo({ left: to, behavior: settled === null || settled === page ? 'instant' : 'smooth' })
    settled = page
  })

  // Without a note there is nothing the sheet could lie over.
  $effect(() => {
    if (layout.sheet && !noteReady && !app.opening && app.note?.status !== 'loading') untrack(() => layout.opened())
  })

  // After a reload nothing is shown large any more.
  $effect(() => {
    if (router.cover === 'drawing' && !app.large) untrack(() => layout.opened())
  })

  let swipe = 0
  function onscroll() {
    if (!layout.phone) return
    clearTimeout(swipe)
    // Once it rests, the column in view is the open one.
    swipe = window.setTimeout(() => {
      if (!root) return
      const at = root.scrollLeft
      const near = (['left', 'main', 'right'] as const)
        .map((page) => ({ page, far: Math.abs((column(page)?.offsetLeft ?? Infinity) - at) }))
        .sort((a, b) => a.far - b.far)[0]!
      if (near.far > 2 || near.page === layout.page) return
      settled = near.page
      layout.show(near.page)
    }, 90)
  }

  /** The columns by name, for the switch at the bottom. */
  const pages = $derived.by(() => {
    if (before === null) return []
    const names = strings.flow.names[before]
    const main = drawing ? strings.drawing.kind : before === 'admin' ? (strings.admin.tabs[router.adminTab] ?? names.main) : names.main
    return [
      ...(showLeft ? [{ page: 'left' as const, name: names.left }] : []),
      { page: 'main' as const, name: main },
      ...(showRight ? [{ page: 'right' as const, name: names.right }] : []),
    ]
  })

  // --- Keys and leaving the page --------------------------------------------

  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) {
      if (layout.places && !layout.docked) layout.uncover()
      else layout.show('main')
      return
    }
    if (!(e.metaKey || e.ctrlKey) || e.altKey) return
    const key = e.key.toLowerCase()
    if (key === 's') {
      e.preventDefault()
      void app.note?.push(true)
    } else if (key === 'g' && e.shiftKey) {
      e.preventDefault()
      toggleGraph()
    } else if (key === 'f' && e.shiftKey) {
      e.preventDefault()
      app.openSearch()
    } else if (key === 'd' && e.shiftKey) {
      e.preventDefault()
      void app.openDaily()
    } else if ((key === 'k' && !e.shiftKey) || key === 'o') {
      e.preventDefault()
      app.switcherOpen = true
    } else if (key === 'e' && noteReady && !app.note?.readOnly && !app.note?.draft) {
      e.preventDefault()
      settings.toggleView()
    } else if (key === ',') {
      e.preventDefault()
      app.settingsOpen = true
    }
  }

  function onbeforeunload(e: BeforeUnloadEvent) {
    // Changes the server already has are saved by it; only unsent ones are at risk.
    const n = app.note
    if (n && n.pending > 0) {
      void n.flush()
      e.preventDefault()
    }
  }

  function onvisibilitychange() {
    if (document.visibilityState === 'hidden') void app.note?.flush()
    else tasksStore.refreshToday()
  }
</script>

<svelte:window {onkeydown} {onbeforeunload} />
<svelte:document {onvisibilitychange} />

<!-- The lists beside the views load with them: the main bundle is close to its limit. -->
{#snippet beforeView()}
  {#if before === 'note'}
    <Incoming />
  {:else if before === 'tasks'}
    {#await import('./TaskGroups.svelte') then m}<m.default />{/await}
  {:else if before === 'calendar'}
    {#await import('./Months.svelte') then m}<m.default />{/await}
  {:else if before === 'graph'}
    {#await import('./GraphFolders.svelte') then m}<m.default />{/await}
  {:else if before === 'admin'}
    {#await import('./AdminAreas.svelte') then m}<m.default />{/await}
  {:else if before === 'tutorials'}
    {#await import('./Topics.svelte') then m}<m.default />{/await}
  {/if}
{/snippet}

{#snippet afterView()}
  {#if after === 'note'}
    <Outgoing />
  {:else if after === 'tasks'}
    {#await import('./TaskSources.svelte') then m}<m.default />{/await}
  {:else if after === 'calendar'}
    {#await import('./DayTasks.svelte') then m}<m.default />{/await}
  {:else if after === 'graph'}
    {#await import('./GraphNote.svelte') then m}<m.default />{/await}
  {:else if after === 'detail'}
    {@render layout.detail?.()}
  {/if}
{/snippet}

<!-- Comments or headings under one head that stays in view and closes them. -->
{#snippet panelOf(what: 'comments' | 'details', session: NoteSession)}
  <header>
    <h2>{what === 'comments' ? strings.comments.title : strings.view.details}</h2>
    <button type="button" aria-label={strings.flow.closeDetail} title={strings.flow.closeDetail} onclick={() => app.togglePanel(what, false)}><Icon name="close" size={18} /></button>
  </header>
  {#if what === 'comments'}<CommentsPanel {session} />{:else}<DetailsPanel {session} />{/if}
{/snippet}

<div class="shell" class:docked={layout.docked} class:over={layout.wide}>
  <Toolbar {openThreads} />
  {#if layout.places}
    <div class="sidebar" class:floating={!layout.docked}><Places /></div>
  {/if}
  <!-- A sidebar that covers the columns goes when they are used again. -->
  <div class="columns" class:has-left={showLeft} class:has-right={showRight} class:wired={layout.wide} bind:this={root} inert={!!layout.sheet} {onscroll} onpointerdowncapture={() => layout.uncover()}>
    {#if showLeft}
      <div class="col col-left">
        <div class="side">
          {@render beforeView()}
          {#if stacked}{@render afterView()}{/if}
        </div>
      </div>
    {/if}
    <!-- What is typed while the next note opens must not end up in this one. -->
    <main class="col col-main" inert={!!app.opening} use:mousePlace class:alone={layout.wide && !showRight}>
      {#if router.view === 'admin'}
        <!-- Loaded on demand: the main bundle is close to its limit. -->
        {#await import('./AdminView.svelte') then m}<m.default />{/await}
      {:else if router.view === 'tutorials'}
        {#await import('./TutorialsView.svelte') then m}<m.default />{/await}
      {:else if router.view === 'graph'}
        {#await import('./GraphView.svelte') then m}
          {#key app.somaId}<m.default center={app.lastNotePath} />{/key}
        {/await}
      {:else if router.view === 'calendar'}
        {#await import('./CalendarView.svelte') then m}
          {#key app.somaId}<m.default />{/key}
        {/await}
      {:else if router.view === 'tasks'}
        {#await import('./TasksView.svelte') then m}
          {#key app.somaId}<m.default />{/key}
        {/await}
      {:else if app.note}
        {#key app.note}
          <NoteView session={app.note} />
        {/key}
      {:else if app.somasLoaded && app.somas.length === 0}
        <EmptyState title={strings.somas.none} text={strings.somas.noneText}>
          <button type="button" class="button" onclick={createSoma}>{strings.somas.create}</button>
        </EmptyState>
      {:else}
        <EmptyState />
      {/if}
    </main>
    {#if showRight}
      <div class="col col-right">
        {#if (after === 'comments' || after === 'details') && app.note}
          <div class="beside">{@render panelOf(after, app.note)}</div>
        {:else}
          <div class="side">{@render afterView()}</div>
        {/if}
      </div>
    {/if}
    {#if layout.wide && root}
      <Wires {root} title={titleOf} anchors={anchorsOf} keep={after !== 'tasks'} />
    {/if}
  </div>
  {#if layout.sheet && noteReady && app.note}
    <button type="button" class="scrim" tabindex="-1" aria-label={strings.flow.closeDetail} onclick={() => layout.opened()}></button>
    <div class="sheet">
      {@render panelOf(layout.sheet, app.note)}
    </div>
  {/if}
  {#if layout.phone}
    {#if !layout.places && !layout.sheet && pages.length > 1}
      <Capsule {pages} />
    {/if}
  {:else}
    <PathBar />
  {/if}
</div>

{#if app.linkDialog}
  <LinkDialog path={app.linkDialog} />
{/if}

<ConfirmDialog />
<PromptDialog />
<ProfileDialog />
<ShareDialog />
<TrashDialog />
<HistoryDialog />
<QuickSwitcher />
<SettingsDialog />

<style>
  .shell {
    position: relative;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    grid-template-columns: auto minmax(0, 1fr);
    height: 100%;
  }
  /* The toolbar and the path keep their rows, whichever of them is there. */
  .columns {
    grid-row: 2;
    grid-column: 2;
  }
  .sidebar {
    z-index: 5;
    grid-row: 1 / -1;
    grid-column: 1;
    box-sizing: border-box;
    width: var(--sidebar-width);
    min-height: 0;
    padding-top: var(--toolbar-height);
    border-right: 1px solid var(--line);
    background: color-mix(in srgb, var(--bg-side) 70%, transparent);
  }
  .sidebar.floating {
    position: absolute;
    z-index: 25;
    top: var(--toolbar-height);
    bottom: 0;
    left: 0;
    width: 280px;
    padding-top: 0;
    border-top: 1px solid var(--line);
    background: var(--bg-side);
    box-shadow: var(--shadow);
  }
  /* Beside the sidebar the lists make do with a little less. */
  @media (max-width: 1519px) {
    .docked {
      --left-width: 240px;
      --right-width: 280px;
    }
  }
  @media (max-width: 760px) {
    .sidebar.floating {
      right: 0;
      width: auto;
      border-right: 0;
      box-shadow: none;
    }
  }
  /* Phones: comments and headings lie over the note, whose title stays in view. */
  .scrim,
  .sheet {
    position: absolute;
    z-index: 26;
    right: 0;
    bottom: 0;
    left: 0;
  }
  .scrim {
    top: var(--toolbar-height);
    border: 0;
    background: color-mix(in srgb, var(--bg-side) 60%, transparent);
    animation: appear 0.2s ease-out;
  }
  .sheet {
    display: flex;
    top: calc(var(--toolbar-height) + 64px);
    flex-direction: column;
    overflow: hidden;
    padding-bottom: env(safe-area-inset-bottom);
    border-top: 1px solid var(--line);
    border-radius: 16px 16px 0 0;
    background: var(--bg-side);
    box-shadow: var(--shadow);
    animation: rise 0.24s cubic-bezier(0.2, 0.8, 0.3, 1);
  }
  .beside {
    display: flex;
    flex-direction: column;
    height: 100%;
  }
  :is(.sheet, .beside) > :global(.panel) {
    flex: 1;
    min-height: 0;
    overscroll-behavior: contain;
  }
  .sheet header,
  .beside header {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: space-between;
    padding: 12px 10px 0 20px;
  }
  .sheet h2,
  .beside h2 {
    font-size: var(--row-text);
    font-weight: 650;
  }
  .sheet header button:hover,
  .beside header button:hover {
    background: var(--bg-hover);
    color: var(--text);
  }
  .sheet header button,
  .beside header button {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border: 0;
    border-radius: var(--pill);
    background: none;
    color: var(--text-muted);
    cursor: pointer;
  }
  @keyframes appear {
    from {
      opacity: 0;
    }
  }
  @keyframes rise {
    from {
      transform: translateY(40%);
      opacity: 0;
    }
  }
  .button {
    height: 36px;
    padding: 0 var(--space-4);
    border: 0;
    border-radius: 999px;
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 550;
    cursor: pointer;
  }
</style>
