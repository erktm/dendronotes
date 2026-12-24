<script lang="ts" module>
  /** What a new broadcast starts with (a banner that is also sent). */
  export interface BroadcastDraft {
    message: string
    everyone: boolean
    groups: number[]
    /** Goes to the admins. */
    admins?: boolean
  }
</script>

<script lang="ts">
  // Writes a message to everyone, to groups or to single people and sends it
  // by e-mail. What was typed stays when the dialog closes, until it is sent.
  import { SvelteSet } from 'svelte/reactivity'
  import * as admin from '../lib/api/admin'
  import type { Group, User } from '../lib/api/soma'
  import { closeOnBackdrop } from '../lib/actions'
  import { bannerHTML, paragraphs } from '../lib/bannerText'
  import { errorMessage } from '../lib/errors'
  import { app } from '../lib/state/app.svelte'
  import { strings } from '../lib/strings'

  let { onsent }: { onsent?: () => void } = $props()

  const t = strings.admin.broadcasts

  let dialog: HTMLDialogElement | undefined = $state()
  let shown = $state(false)
  let subject = $state('')
  let message = $state('')
  let everyone = $state(false)
  let filter = $state('')
  let busy = $state(false)
  let formError = $state('')
  const groupIds = new SvelteSet<number>()
  const userIds = new SvelteSet<number>()

  let groups = $state.raw<Group[]>([])
  let users = $state.raw<User[]>([])
  let reach = $state.raw<admin.BroadcastReach | null>(null)

  const name = (u: User) => u.displayName || u.username
  const listed = $derived.by(() => {
    const q = filter.trim().toLowerCase()
    const has = (...words: string[]) => !q || words.some((w) => w.toLowerCase().includes(q))
    return {
      groups: groups.filter((g) => has(g.name)),
      users: users.filter((u) => has(u.username, u.displayName, u.email)),
    }
  })
  const audience = $derived<admin.BroadcastAudience>(
    everyone ? { everyone: true, groups: [], users: [] } : { everyone: false, groups: [...groupIds], users: [...userIds] },
  )
  const count = $derived(reach?.recipients ?? 0)

  function clear() {
    subject = message = filter = ''
    everyone = false
    groupIds.clear()
    userIds.clear()
  }

  export async function open(draft?: BroadcastDraft) {
    formError = ''
    if (draft) {
      clear()
      message = draft.message
      everyone = draft.everyone
      for (const id of draft.groups) groupIds.add(id)
    }
    shown = true
    dialog?.showModal()
    try {
      const [g, u] = await Promise.all([admin.groups(), admin.users()])
      groups = g.filter((x) => !x.everyone)
      users = u.filter((x) => !x.disabled)
      if (draft?.admins) for (const x of users) if (x.role === 'admin') userIds.add(x.id)
    } catch (err) {
      formError = errorMessage(err)
    }
  }

  // How many it reaches, asked again a moment after every choice.
  $effect(() => {
    const to = audience
    if (!shown) return
    reach = null
    if (!to.everyone && !to.groups.length && !to.users.length) return
    let current = true
    const timer = setTimeout(() => {
      admin.broadcastReach(to).then(
        (r) => {
          if (current) reach = r
        },
        (err) => {
          if (current) formError = errorMessage(err)
        },
      )
    }, 150)
    return () => {
      current = false
      clearTimeout(timer)
    }
  })

  function toggle(set: SvelteSet<number>, id: number) {
    if (!set.delete(id)) set.add(id)
  }

  async function submit(e: SubmitEvent) {
    e.preventDefault()
    const to = audience
    const ok = await app.ask({ title: t.confirm(count), message: t.confirmText(subject.trim()), confirmLabel: t.send })
    if (!ok) return
    busy = true
    formError = ''
    try {
      const sent = await admin.sendBroadcast({ subject, message, to })
      app.toast(t.sent(sent.recipients), 'info')
      clear()
      dialog?.close()
      onsent?.()
    } catch (err) {
      formError = errorMessage(err)
    } finally {
      busy = false
    }
  }
</script>

<dialog class="admin-dialog wide" bind:this={dialog} use:closeOnBackdrop onclose={() => (shown = false)} aria-labelledby="broadcast-title">
  <form onsubmit={submit}>
    <h2 id="broadcast-title">{t.create}</h2>

    <label for="bc-subject">{t.subject}</label>
    <input id="bc-subject" class="admin-field" type="text" maxlength="150" autocomplete="off" required bind:value={subject} />

    <label for="bc-text">{t.message}</label>
    <textarea id="bc-text" class="admin-field area" rows="5" maxlength="5000" required bind:value={message}></textarea>
    <p class="hint">{t.messageHint}</p>
    {#if message.trim()}
      <div class="preview" role="group" aria-label={t.preview}>
        <!-- Only through bannerHTML, which sanitizes. -->
        {#each paragraphs(message) as p, i (i)}<p>{@html bannerHTML(p)}</p>{/each}
      </div>
    {/if}

    <fieldset>
      <legend>{t.to}</legend>
      <label class="check"><input type="radio" name="bc-to" value={false} bind:group={everyone} /> {t.chosen}</label>
      <label class="check"><input type="radio" name="bc-to" value={true} bind:group={everyone} /> {t.everyone}</label>
    </fieldset>

    {#if !everyone}
      <input class="admin-field find" type="search" placeholder={t.filter} aria-label={t.filter} bind:value={filter} onkeydown={(e) => e.key === 'Enter' && e.preventDefault()} />
      <div class="people" role="group" aria-label={t.chosen}>
        {#each listed.groups as g (g.id)}
          <label class="row">
            <input type="checkbox" checked={groupIds.has(g.id)} onchange={() => toggle(groupIds, g.id)} />
            <strong>{g.name}</strong><span>{t.members(g.members)}</span>
          </label>
        {/each}
        {#each listed.users as u (u.id)}
          <label class="row" class:off={!u.email}>
            <input type="checkbox" disabled={!u.email && !userIds.has(u.id)} checked={userIds.has(u.id)} onchange={() => toggle(userIds, u.id)} />
            {name(u)}<span>{u.email || t.noAddress}</span>
          </label>
        {/each}
        {#if !listed.groups.length && !listed.users.length}<p class="nobody">{t.noMatch}</p>{/if}
      </div>
    {/if}

    <p class="reach" role="status">
      {#if reach}{t.reach(reach.recipients)}{#if reach.withoutAddress.length}{' '}{t.without(reach.withoutAddress)}{/if}{/if}
    </p>
    {#if formError}<p class="error" role="alert">{formError}</p>{/if}
    <div class="admin-actions">
      <button type="button" class="admin-btn" onclick={() => dialog?.close()}>{strings.admin.cancel}</button>
      <button type="submit" class="admin-btn primary" disabled={busy || !subject.trim() || !message.trim() || !count}>
        {count ? t.sendTo(count) : t.send}
      </button>
    </div>
  </form>
</dialog>

<style>
  .wide {
    width: min(92vw, 560px);
  }
  .area {
    height: auto;
    padding: var(--space-2) var(--space-3);
    line-height: 1.45;
    resize: vertical;
  }
  .hint {
    margin-top: 4px;
    font-size: var(--text-xs);
  }
  .preview {
    max-height: 180px;
    margin-top: 10px;
    padding: 2px 0 2px 12px;
    overflow: auto;
    border-left: 2px solid var(--line-strong);
    overflow-wrap: anywhere;
  }
  .preview p {
    color: var(--text);
  }
  .preview :global(a) {
    color: var(--accent);
  }
  .preview p + p {
    margin-top: 8px;
  }
  fieldset {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 20px;
    margin: 14px 0 0;
    padding: 0;
    border: 0;
  }
  legend {
    margin-bottom: 4px;
    padding: 0;
    font-size: var(--text-sm);
    font-weight: 550;
  }
  label.check {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
    font-weight: 400;
    cursor: pointer;
  }
  input[type='radio'],
  input[type='checkbox'] {
    margin: 0;
    accent-color: var(--accent);
  }
  .find {
    height: 34px;
    margin-top: 10px;
    font-size: var(--text-sm);
  }
  .people {
    max-height: 190px;
    margin-top: 6px;
    overflow: auto;
  }
  label.row {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 32px;
    margin: 0;
    padding: 0 4px;
    border-radius: 6px;
    font-weight: 400;
    cursor: pointer;
  }
  label.row:hover {
    background: var(--bg-hover);
  }
  .row strong {
    font-weight: 600;
  }
  .row span {
    margin-left: auto;
    overflow: hidden;
    color: var(--text-faint);
    font-size: var(--text-xs);
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  label.row.off {
    color: var(--text-faint);
    cursor: default;
  }
  .nobody {
    padding: 8px 4px;
  }
  .reach {
    min-height: 20px;
    margin-top: 12px;
  }
  .error {
    margin-top: 6px;
    color: var(--err);
  }
</style>
