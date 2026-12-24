<script lang="ts" module>
  /** The areas of the administration, in the order they are listed. */
  export const adminAreas = ['users', 'groups', 'somas', 'banners', 'broadcasts', 'icons', 'sessions', 'server', 'audit'] as const
  export type AdminArea = (typeof adminAreas)[number]
  export const adminArea = (tab: string): AdminArea => ((adminAreas as readonly string[]).includes(tab) ? (tab as AdminArea) : 'users')
</script>

<script lang="ts">
  import { app } from '../lib/state/app.svelte'
  import { router } from '../lib/router.svelte'
  import { strings } from '../lib/strings'

  const open = $derived(adminArea(router.adminTab))
</script>

<nav aria-label={strings.admin.title}>
  <h2 class="io">{strings.admin.areas}</h2>
  <div class="rows" data-wire-list>
    <!-- Without e-mail on the server there is nothing to send. -->
    {#each adminAreas.filter((a) => a !== 'broadcasts' || app.mailEnabled) as a (a)}
      <button type="button" class="r" class:picked={a === open} data-wire-in={a === open ? '' : undefined} aria-current={a === open ? 'page' : undefined} onclick={() => router.goAdmin(a)}>
        <span class="r-name" data-wire-end={a === open ? '' : undefined}>{strings.admin.tabs[a]}</span>
      </button>
    {/each}
  </div>
</nav>
