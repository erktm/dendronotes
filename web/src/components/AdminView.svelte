<script lang="ts">
  import AdminUsers from './AdminUsers.svelte'
  import AdminGroups from './AdminGroups.svelte'
  import AdminSomas from './AdminSomas.svelte'
  import AdminSessions from './AdminSessions.svelte'
  import AdminServer from './AdminServer.svelte'
  import AdminAudit from './AdminAudit.svelte'
  import EmptyState from './EmptyState.svelte'
  import { adminArea } from './AdminAreas.svelte'
  import { app } from '../lib/state/app.svelte'
  import { router } from '../lib/router.svelte'
  import { strings } from '../lib/strings'

  // Loaded on demand: the main bundle is close to its limit.
  const loadBanners = () => import('./AdminBanners.svelte')
  const loadBroadcasts = () => import('./AdminBroadcasts.svelte')
  const loadIcons = () => import('./AdminIcons.svelte')
  const tab = $derived(adminArea(router.adminTab))
</script>

{#if !app.isAdmin}
  <EmptyState title={strings.errors.byCode.forbidden} text="" />
{:else}
  <section class="page admin" aria-labelledby="admin-title">
    <header class="page-head"><h1 id="admin-title" data-wire-title>{strings.admin.tabs[tab]}</h1></header>
    <div class="body">
      {#if tab === 'users'}
        <AdminUsers />
      {:else if tab === 'groups'}
        <AdminGroups />
      {:else if tab === 'somas'}
        <AdminSomas />
      {:else if tab === 'banners'}
        {#await loadBanners() then m}
          <m.default />
        {/await}
      {:else if tab === 'broadcasts'}
        {#await loadBroadcasts() then m}
          <m.default />
        {/await}
      {:else if tab === 'icons'}
        {#await loadIcons() then m}
          <m.default />
        {/await}
      {:else if tab === 'sessions'}
        <AdminSessions />
      {:else if tab === 'server'}
        <AdminServer />
      {:else}
        <AdminAudit />
      {/if}
    </div>
  </section>
{/if}

<style>
  .admin {
    --page-measure: 760px;
  }
  .body {
    margin-top: 16px;
  }
  .body :global(.admin-page) {
    padding: 0;
  }
</style>
