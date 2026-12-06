<script lang="ts">
  import Logo from './Logo.svelte'
  import Icon from './Icon.svelte'
  import { app } from '../lib/state/app.svelte'
  import { tasksStore } from '../lib/state/tasks.svelte'
  import { brand, strings } from '../lib/strings'

  let {
    view,
    onfiles,
    onsearch,
    ontasks,
    onopensettings,
    graph,
    ongraph,
    calendar,
    oncalendar,
    admin,
    onadmin,
    tutorials,
    ontutorials,
  }: {
    /** What the open sidebar shows; null when it is closed or the graph or admin area is open. */
    view: 'files' | 'search' | 'tasks' | null
    onfiles: () => void
    onsearch: () => void
    ontasks: () => void
    onopensettings: () => void
    /** The graph view is open. */
    graph: boolean
    ongraph: () => void
    /** The calendar is open. */
    calendar: boolean
    oncalendar: () => void
    /** The admin area is open. */
    admin: boolean
    onadmin: () => void
    /** The tutorials are open. */
    tutorials: boolean
    ontutorials: () => void
  } = $props()
</script>

<nav class="rail" aria-label={strings.nav.main}>
  <div class="brand" title={brand.name}><Logo size={28} /></div>

  <button
    class="item"
    class:active={view === 'files'}
    type="button"
    aria-label={strings.nav.files}
    aria-pressed={view === 'files'}
    title={view === 'files' ? strings.nav.hideFiles : strings.nav.showFiles}
    onclick={onfiles}
  >
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
    </svg>
  </button>
  <button
    class="item"
    class:active={view === 'search'}
    type="button"
    aria-label={strings.nav.search}
    aria-pressed={view === 'search'}
    title={strings.search.open}
    onclick={onsearch}
  >
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 5 5" />
    </svg>
  </button>
  <button
    class="item"
    class:active={view === 'tasks'}
    type="button"
    aria-label={tasksStore.overdue ? `${strings.nav.tasks}, ${strings.tasks.overdueCount(tasksStore.overdue)}` : strings.nav.tasks}
    aria-pressed={view === 'tasks'}
    title={tasksStore.overdue ? `${strings.tasks.open} (${strings.tasks.overdueCount(tasksStore.overdue)})` : strings.tasks.open}
    onclick={ontasks}
  >
    <Icon name="task" size={20} />
    {#if tasksStore.overdue}<span class="badge" aria-hidden="true">{tasksStore.overdue > 99 ? '99+' : tasksStore.overdue}</span>{/if}
  </button>

  <button
    class="item"
    class:active={calendar}
    type="button"
    aria-label={strings.calendar.title}
    aria-pressed={calendar}
    title={calendar ? strings.calendar.close : strings.calendar.open}
    onclick={oncalendar}
  >
    <Icon name="calendar" size={20} />
  </button>

  <button
    class="item"
    class:active={graph}
    type="button"
    aria-label={strings.graph.title}
    aria-pressed={graph}
    title={graph ? strings.graph.close : strings.graph.open}
    onclick={ongraph}
  >
    <Icon name="graph" size={20} />
  </button>

  <div class="spacer"></div>

  {#if app.isAdmin}
    <button
      class="item"
      class:active={admin}
      type="button"
      aria-label={strings.admin.open}
      aria-pressed={admin}
      title={admin ? strings.admin.back : strings.admin.open}
      onclick={onadmin}
    >
      <Icon name="admin" size={20} />
    </button>
  {/if}

  <button
    class="item"
    class:active={tutorials}
    type="button"
    aria-label={strings.tutorials.open}
    aria-pressed={tutorials}
    title={tutorials ? strings.tutorials.back : strings.tutorials.open}
    onclick={ontutorials}
  >
    <Icon name="book" size={20} />
  </button>

  <button class="item" type="button" aria-label={strings.nav.settings} title={strings.settings.open} onclick={onopensettings}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </svg>
  </button>
</nav>

<style>
  .rail {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-1);
    padding: var(--space-3) 0;
    background: var(--bg-sunken);
    border-right: 1px solid var(--line);
  }
  .brand {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    margin-bottom: var(--space-3);
  }
  .spacer {
    flex: 1;
  }
  .item {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
  }
  .item:hover {
    background: var(--bg-hover);
    color: var(--text);
  }
  .item.active {
    background: var(--accent-soft);
    color: var(--accent);
  }
  .item:has(.badge) {
    position: relative;
  }
  /* Overdue tasks: in the color of errors, on the page color so it reads in every palette. */
  .badge {
    position: absolute;
    top: 1px;
    right: 0;
    min-width: 16px;
    height: 16px;
    padding: 0 4px;
    border-radius: 999px;
    background: var(--err);
    color: var(--bg);
    font-size: 10px;
    font-weight: 700;
    line-height: 16px;
    pointer-events: none;
  }
  svg {
    width: 20px;
    height: 20px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
