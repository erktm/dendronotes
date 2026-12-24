<script lang="ts">
  import { tick } from 'svelte'
  import { closeOnBackdrop } from '../lib/actions'
  import Icon from './Icon.svelte'
  import Avatar from './Avatar.svelte'
  import { app } from '../lib/state/app.svelte'
  import { layout } from '../lib/state/layout.svelte'
  import * as admin from '../lib/api/admin'
  import type { User } from '../lib/api/soma'
  import { errorMessage } from '../lib/errors'
  import { strings } from '../lib/strings'

  const t = strings.admin

  let users = $state.raw<User[] | null>(null)
  let tokenCounts = $state.raw<Record<string, number>>({})
  let filter = $state('')

  async function load() {
    try {
      const r = await admin.usersWithTokens()
      users = r.users
      tokenCounts = r.tokens
    } catch (err) {
      app.toast(errorMessage(err))
    }
  }
  $effect(() => {
    void load()
  })

  const shown = $derived.by(() => {
    const q = filter.trim().toLowerCase()
    return (users ?? []).filter(
      (u) => !q || u.username.toLowerCase().includes(q) || u.displayName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q),
    )
  })

  // --- The chosen account, in the right column --------------------------------

  // Beside the list there is always one; where it takes the list's place, none at first.
  let pickedId = $state<number | null>(layout.wide ? (app.user?.id ?? null) : null)
  const picked = $derived((users ?? []).find((u) => u.id === pickedId) ?? null)
  $effect(() => {
    layout.detail = picked ? detail : null
    return () => (layout.detail = null)
  })

  function pick(u: User) {
    pickedId = u.id
    if (layout.phone) void tick().then(() => layout.show('right'))
  }

  // --- Dialog ----------------------------------------------------------------

  type Mode = 'create' | 'edit' | 'password' | 'delete'
  let dialog: HTMLDialogElement | undefined = $state()
  let mode = $state<Mode>('create')
  let target = $state.raw<User | null>(null)
  let form = $state({
    username: '',
    displayName: '',
    email: '',
    password: '',
    role: 'user' as 'admin' | 'user',
    transferTo: 0,
    sendWelcome: false,
  })
  // A welcome e-mail needs an address; with it, the password may stay empty.
  const welcome = $derived(app.mailEnabled && form.sendWelcome && form.email.trim() !== '')
  let busy = $state(false)
  let formError = $state('')

  function openDialog(m: Mode, u: User | null) {
    mode = m
    target = u
    formError = ''
    form = {
      username: u?.username ?? '',
      displayName: u?.displayName ?? '',
      email: u?.email ?? '',
      password: '',
      role: u?.role ?? 'user',
      transferTo: app.user?.id ?? 0,
      sendWelcome: app.mailEnabled,
    }
    dialog?.showModal()
  }

  async function submit(e: SubmitEvent) {
    e.preventDefault()
    busy = true
    formError = ''
    try {
      if (mode === 'create') {
        const { username, displayName, email, password, role } = form
        const u = await admin.createUser({ username, displayName, email, password, role, sendWelcome: welcome })
        app.toast(t.userCreated(u.username), 'info')
      } else if (mode === 'edit' && target) {
        await admin.updateUser(target.id, { displayName: form.displayName, email: form.email, role: form.role })
        app.toast(t.userSaved(target.username), 'info')
      } else if (mode === 'password' && target) {
        await admin.setPassword(target.id, form.password)
        app.toast(t.passwordSet(target.username), 'info')
      } else if (mode === 'delete' && target) {
        await admin.deleteUser(target.id, form.transferTo || undefined)
        app.toast(t.userDeleted(target.username), 'info')
        void app.refreshSomas()
      }
      dialog?.close()
      await load()
    } catch (err) {
      formError = errorMessage(err)
    } finally {
      busy = false
    }
  }

  async function toggleDisabled(u: User) {
    try {
      await admin.updateUser(u.id, { disabled: !u.disabled })
      await load()
    } catch (err) {
      app.toast(errorMessage(err))
    }
  }

  async function revokeTokens(u: User) {
    const ok = await app.ask({ title: t.revokeTokensTitle(u.username), message: t.revokeTokensText, confirmLabel: t.revokeTokens, danger: true })
    if (!ok) return
    try {
      const r = await admin.revokeUserTokens(u.id)
      app.toast(t.tokensRevoked(r.revoked), 'info')
      await load()
    } catch (err) {
      app.toast(errorMessage(err))
    }
  }

  async function disableTwoFactor(u: User) {
    const ok = await app.ask({ title: t.disableTwoFactorTitle(u.username), message: t.disableTwoFactorText, confirmLabel: t.disableTwoFactor, danger: true })
    if (!ok) return
    try {
      await admin.disableUserTwoFactor(u.id)
      app.toast(t.twoFactorDisabled(u.username), 'info')
      await load()
    } catch (err) {
      app.toast(errorMessage(err))
    }
  }

  async function endSessions(u: User) {
    try {
      await admin.endUserSessions(u.id)
      app.toast(t.sessionsEnded(u.username), 'info')
    } catch (err) {
      app.toast(errorMessage(err))
    }
  }

  const title = $derived(
    mode === 'create'
      ? t.newUser
      : mode === 'edit'
        ? t.editUser(target?.username ?? '')
        : mode === 'password'
          ? t.resetTitle(target?.username ?? '')
          : t.deleteTitle(target?.username ?? ''),
  )
</script>

{#snippet detail()}
  {#if picked}
    {@const u = picked}
    {@const me = u.id === app.user?.id}
    <section class="detail" aria-label={t.userDetail(u.username)}>
      <h2 class="io">{t.userLabel}</h2>
      <div class="r head" data-wire-out="user" data-wire-fixed>
        <strong class="r-name">{u.displayName || u.username}</strong>
        <button type="button" class="v-btn close" aria-label={strings.flow.closeDetail} title={strings.flow.closeDetail} onclick={() => (pickedId = null)}><Icon name="close" size={14} /></button>
      </div>
      <dl>
        <dt>{t.username}</dt>
        <dd>{u.username}</dd>
        {#if u.email}<dt>{t.email}</dt><dd>{u.email}</dd>{/if}
        <dt>{t.role}</dt>
        <dd>{u.role === 'admin' ? t.roleAdmin : t.roleUser}</dd>
        <dt>{t.source}</dt>
        <dd>{strings.profile.sources[u.source] ?? u.source}</dd>
        <dt>{t.status}</dt>
        <dd>
          {u.disabled ? t.disabled : t.active}
          {#if u.twoFactor}<br />{t.twoFactorOn}{/if}
          {#if tokenCounts[String(u.id)]}<br />{t.tokens(tokenCounts[String(u.id)] ?? 0)}{/if}
        </dd>
        <dt>{t.lastLogin}</dt>
        <dd>{admin.formatDate(u.lastLoginAt) || t.never}</dd>
      </dl>
      <div class="do" role="group" aria-label={t.actions(u.username)}>
        <button type="button" onclick={() => openDialog('edit', u)}>{t.edit}</button>
        {#if u.source === 'local'}
          <button type="button" onclick={() => openDialog('password', u)}>{t.resetPassword}</button>
        {/if}
        <button type="button" onclick={() => endSessions(u)}>{t.endSessions}</button>
        {#if tokenCounts[String(u.id)]}
          <button type="button" onclick={() => revokeTokens(u)}>{t.revokeTokens}</button>
        {/if}
        {#if u.twoFactor}
          <button type="button" onclick={() => disableTwoFactor(u)}>{t.disableTwoFactor}</button>
        {/if}
        {#if !me}
          <button type="button" onclick={() => toggleDisabled(u)}>{u.disabled ? t.enable : t.disable}</button>
          <button type="button" class="danger" onclick={() => openDialog('delete', u)}>{t.deleteUser}</button>
        {/if}
      </div>
    </section>
  {/if}
{/snippet}

<div class="admin-page">
  <div class="admin-toolbar">
    <input class="admin-filter" type="search" placeholder={t.searchUsers} aria-label={t.searchUsers} bind:value={filter} />
    <button type="button" class="admin-btn primary" onclick={() => openDialog('create', null)}>
      <Icon name="plus" size={15} />
      {t.newUser}
    </button>
  </div>

  {#if users === null}
    <p class="admin-empty">{t.loading}</p>
  {:else}
    <div class="admin-scroll">
      <table class="admin-table">
        <thead>
          <tr>
            <th>{t.username}</th>
            <th>{t.role}</th>
            <th class="when">{t.lastLogin}</th>
          </tr>
        </thead>
        <tbody>
          {#each shown as u (u.id)}
            {@const me = u.id === app.user?.id}
            <tr class:picked={u.id === pickedId} data-wire-from={u.id === pickedId ? 'user' : undefined}>
              <td>
                <button type="button" class="person" aria-pressed={u.id === pickedId} onclick={() => pick(u)}>
                  <Avatar id={u.id} name={u.displayName || u.username} avatar={u.avatar} size={26} />
                  <strong>{u.displayName || u.username}</strong>
                  {#if u.disabled}<span class="off">{t.disabled}</span>{/if}
                </button>
              </td>
              <td class="admin-muted">{u.role === 'admin' ? t.roleAdmin : me ? t.you : ''}</td>
              <td class="admin-muted nowrap when">{admin.formatDate(u.lastLoginAt) || t.never}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</div>

<dialog class="admin-dialog" bind:this={dialog} use:closeOnBackdrop aria-labelledby="user-dialog-title">
  <form onsubmit={submit}>
    <h2 id="user-dialog-title">{title}</h2>
    {#if mode === 'create' || mode === 'edit'}
      {#if mode === 'create'}
        <label for="u-name">{t.username}</label>
        <input id="u-name" class="admin-field" bind:value={form.username} required minlength="2" maxlength="64" autocomplete="off" spellcheck="false" />
      {/if}
      <label for="u-display">{t.displayName}</label>
      <input id="u-display" class="admin-field" bind:value={form.displayName} maxlength="100" autocomplete="off" />
      <label for="u-email">{t.email}</label>
      <input id="u-email" class="admin-field" type="email" bind:value={form.email} maxlength="254" autocomplete="off" />
      <label for="u-role">{t.role}</label>
      <select id="u-role" class="admin-field" bind:value={form.role}>
        <option value="user">{t.roleUser}</option>
        <option value="admin">{t.roleAdmin}</option>
      </select>
      {#if mode === 'create'}
        {#if app.mailEnabled}
          <label class="check">
            <input type="checkbox" bind:checked={form.sendWelcome} disabled={!form.email.trim()} />
            {t.sendWelcome}
          </label>
        {/if}
        <label for="u-pw">{welcome ? t.passwordOptional : t.initialPassword}</label>
        <input
          id="u-pw"
          class="admin-field"
          type="password"
          bind:value={form.password}
          required={!welcome}
          minlength="10"
          autocomplete="new-password"
        />
        <p>{welcome ? t.sendWelcomeHint : strings.profile.minLength}</p>
      {/if}
    {:else if mode === 'password'}
      <p>{t.resetText}</p>
      <label for="u-newpw">{strings.profile.next}</label>
      <input id="u-newpw" class="admin-field" type="password" bind:value={form.password} required minlength="10" autocomplete="new-password" />
      <p>{strings.profile.minLength}</p>
    {:else}
      <p>{t.deleteText}</p>
      <label for="u-heir">{t.transferTo}</label>
      <select id="u-heir" class="admin-field" bind:value={form.transferTo}>
        {#each (users ?? []).filter((x) => x.id !== target?.id) as x (x.id)}
          <option value={x.id}>{x.displayName || x.username}</option>
        {/each}
        <option value={0}>{t.transferNone}</option>
      </select>
    {/if}
    {#if formError}<p class="error" role="alert">{formError}</p>{/if}
    <div class="admin-actions">
      <button type="button" class="admin-btn" onclick={() => dialog?.close()}>{t.cancel}</button>
      <button type="submit" class="admin-btn {mode === 'delete' ? 'danger' : 'primary'}" disabled={busy}>
        {mode === 'create' ? t.createUser : mode === 'delete' ? t.deleteUser : mode === 'password' ? t.resetPassword : t.save}
      </button>
    </div>
  </form>
</dialog>

<style>
  .check {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-weight: 400;
    cursor: pointer;
  }
  .check input {
    accent-color: var(--accent);
  }
  tr {
    position: relative;
  }
  .person {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }
  /* The whole row chooses the account. */
  .person::after {
    position: absolute;
    inset: 0;
    content: '';
  }
  .person strong {
    font-weight: 500;
  }
  tr:hover .person strong {
    color: var(--accent);
  }
  @media (max-width: 760px) {
    .when {
      display: none;
    }
  }
  .picked .person strong {
    font-weight: 650;
  }
  .off {
    color: var(--text-faint);
    font-size: var(--text-xs);
  }
  .head {
    flex-wrap: nowrap;
    cursor: default;
  }
  .head:hover {
    background: none;
  }
  .close {
    min-width: 24px;
    height: 24px;
    margin-left: auto;
    padding: 0;
  }
  dl {
    margin: 4px 0 18px;
    padding: 0 24px;
    font-size: 14px;
    line-height: 20px;
  }
  dt {
    margin-top: 10px;
    color: var(--text-faint);
    font-size: 12.5px;
  }
  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .do {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    padding: 0 24px 24px;
  }
  .do button {
    padding: 3px 0;
    border: 0;
    background: none;
    color: var(--accent);
    font-size: 14px;
    text-align: left;
    cursor: pointer;
  }
  .do button:hover {
    text-decoration: underline;
  }
  .do .danger {
    color: var(--err);
  }
  :global(.wired) dl,
  :global(.wired) .do {
    padding-left: 54px;
  }
  .error {
    margin-top: 10px !important;
    color: var(--err) !important;
  }
</style>
