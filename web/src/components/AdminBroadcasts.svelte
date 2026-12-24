<script lang="ts">
  // Admin → Broadcasts: messages sent by e-mail, newest first, and a new one.
  import BroadcastDialog from './BroadcastDialog.svelte'
  import Icon from './Icon.svelte'
  import * as admin from '../lib/api/admin'
  import type { Broadcast } from '../lib/api/admin'
  import { bannerHTML, paragraphs } from '../lib/bannerText'
  import { errorMessage } from '../lib/errors'
  import { app } from '../lib/state/app.svelte'
  import { strings } from '../lib/strings'

  const t = strings.admin.broadcasts

  let list = $state.raw<Broadcast[] | null>(null)
  let dialog: BroadcastDialog | undefined = $state()

  async function load() {
    try {
      list = await admin.broadcasts()
    } catch (err) {
      app.toast(errorMessage(err))
    }
  }
  $effect(() => {
    if (app.mailEnabled) void load()
  })
  // While messages wait in the outbox the numbers change.
  $effect(() => {
    if (!list?.some((b) => b.waiting)) return
    const timer = setTimeout(() => void load(), 3000)
    return () => clearTimeout(timer)
  })
</script>

<div class="admin-page">
  {#if !app.mailEnabled}
    <p class="admin-empty">{strings.admin.mailOff}</p>
  {:else}
    <div class="admin-toolbar">
      <p class="admin-faint intro">{t.text}</p>
      <button type="button" class="admin-btn primary" onclick={() => void dialog?.open()}><Icon name="plus" size={15} /> {t.create}</button>
    </div>
    {#if list === null}
      <p class="admin-empty">{strings.admin.loading}</p>
    {:else if !list.length}
      <p class="admin-empty">{t.none}</p>
    {:else}
      <ul>
        {#each list as b (b.id)}
          <li>
            <details>
              <summary>
                <strong>{b.subject}</strong>
                <span class="state" class:bad={b.failed > 0}>{t.state(b.recipients, b.waiting, b.failed)}</span>
                <span class="meta">{t.meta(admin.formatDate(b.createdAt), b.createdBy ? b.createdBy.displayName || b.createdBy.username : '')}</span>
              </summary>
              <p class="meta to">{t.toList(b.to)}</p>
              {#each paragraphs(b.message) as p, i (i)}<p>{@html bannerHTML(p)}</p>{/each}
            </details>
          </li>
        {/each}
      </ul>
    {/if}
    <BroadcastDialog bind:this={dialog} onsent={() => void load()} />
  {/if}
</div>

<style>
  .intro {
    flex: 1;
    min-width: 0;
    margin: 0;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    border-bottom: 1px solid var(--line);
  }
  summary {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 12px;
    padding: 10px 0;
    list-style: none;
    cursor: pointer;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  summary strong {
    flex: 1;
    min-width: 0;
    font-weight: 550;
    overflow-wrap: anywhere;
  }
  summary:hover strong {
    color: var(--accent);
  }
  .state {
    color: var(--text-muted);
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
  }
  .state.bad {
    color: var(--err);
  }
  .meta {
    width: 100%;
    color: var(--text-faint);
    font-size: 12.5px;
  }
  details :global(a) {
    color: var(--accent);
  }
  details p {
    margin: 0 0 10px;
    overflow-wrap: anywhere;
  }
</style>
