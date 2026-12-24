<script lang="ts">
  import { tick } from 'svelte'
  import { closeOnBackdrop } from '../lib/actions'
  import Avatar from './Avatar.svelte'
  import Icon from './Icon.svelte'
  import AvatarEditor from './AvatarEditor.svelte'
  import TokensSection from './TokensSection.svelte'
  import TwoFactorSection from './TwoFactorSection.svelte'
  import { app } from '../lib/state/app.svelte'
  import * as api from '../lib/api/soma'
  import { errorMessage } from '../lib/errors'
  import { PROFILE_ICONS, profilePages, type ProfilePage } from '../lib/profilePages'
  import { strings } from '../lib/strings'

  let dialog: HTMLDialogElement | undefined = $state()
  let displayName = $state('')
  let email = $state('')
  let current = $state('')
  let next = $state('')
  let repeat = $state('')
  let busy = $state(false)
  let pwError = $state('')

  $effect(() => {
    if (!dialog) return
    if (app.profilePage && !dialog.open) {
      displayName = app.user?.displayName ?? ''
      email = app.user?.email ?? ''
      current = next = repeat = pwError = ''
      dialog.showModal()
      void tick().then(() => dialog?.querySelector<HTMLElement>('nav [aria-current]')?.focus())
    } else if (!app.profilePage && dialog.open) dialog.close()
  })

  const pages = $derived(app.user ? profilePages(app.user, app.mailEnabled) : [])
  // The last page stays while the dialog closes.
  let page = $state<ProfilePage>('account')
  $effect(() => {
    if (app.profilePage) page = app.profilePage
  })
  const name = $derived(app.user ? app.user.displayName || app.user.username : '')
  // Name and e-mail of single sign-on and directory accounts come from there.
  const managed = $derived(app.user?.source === 'oidc' || app.user?.source === 'ldap')

  async function saveProfile(e: SubmitEvent) {
    e.preventDefault()
    busy = true
    try {
      app.setUser(await api.updateProfile({ displayName, email }))
      app.toast(strings.profile.saved, 'info')
    } catch (err) {
      app.toast(errorMessage(err))
    } finally {
      busy = false
    }
  }

  // The time zone of the task reminders: the browser's, sent when they are
  // turned on or when the person picks it later.
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''
  const zone = $derived(app.user?.timeZone || 'UTC')

  async function setMail(key: 'mailComments' | 'mailShares' | 'mailTasks', on: boolean, timeZone?: string) {
    busy = true
    try {
      app.setUser(await api.updateProfile({ [key]: on, ...(timeZone !== undefined && { timeZone }) }))
      app.toast(strings.profile.mailSaved, 'info')
    } catch (err) {
      app.toast(errorMessage(err))
    } finally {
      busy = false
    }
  }

  async function changePassword(e: SubmitEvent) {
    e.preventDefault()
    pwError = ''
    if (next !== repeat) {
      pwError = strings.profile.mismatch
      return
    }
    busy = true
    try {
      await api.changePassword(current, next)
      current = next = repeat = ''
      app.toast(strings.profile.changed, 'info')
    } catch (err) {
      pwError = errorMessage(err)
    } finally {
      busy = false
    }
  }
</script>

<dialog bind:this={dialog} use:closeOnBackdrop aria-labelledby="profile-title" onclose={() => (app.profilePage = null)}>
  {#if app.user}
    <nav aria-label={strings.profile.title}>
      <div class="me">
        <Avatar id={app.user.id} {name} avatar={app.user.avatar} size={36} />
        <span class="names">
          <strong>{name}</strong>
          <span class="muted">{app.user.username}</span>
        </span>
      </div>
      {#each pages as p (p)}
        <button type="button" class="r" class:on={page === p} aria-current={page === p ? 'page' : undefined} aria-label={strings.profile.pages[p]} title={strings.profile.pages[p]} onclick={() => (app.profilePage = p)}>
          <Icon name={PROFILE_ICONS[p]} size={16} />
          <span class="r-name">{strings.profile.pages[p]}</span>
        </button>
      {/each}
    </nav>
    <div class="content">
    <header>
      <h2 id="profile-title">{strings.profile.pages[page]}</h2>
      <button type="button" class="icon-btn" aria-label={strings.profile.close} onclick={() => (app.profilePage = null)}>
        <Icon name="close" size={18} />
      </button>
    </header>
    <!-- The pages stay while the dialog is open: a new token or recovery codes
         are shown only once. -->
    <div hidden={page !== 'picture'}><AvatarEditor user={app.user} /></div>
    <form class="section" hidden={page !== 'account'} onsubmit={saveProfile}>
      <p class="who">
        <strong>{app.user.username}</strong>
        <span class="muted">{strings.profile.signsInVia(strings.profile.sources[app.user.source] ?? app.user.source)}</span>
      </p>
      <label for="profile-name">{strings.profile.displayName}</label>
      <input id="profile-name" bind:value={displayName} maxlength="100" autocomplete="name" readonly={managed} />
      <label for="profile-email">{strings.profile.email}</label>
      <input id="profile-email" type="email" bind:value={email} maxlength="254" autocomplete="email" readonly={managed} />
      {#if managed}
        <p class="hint">{app.user.source === 'ldap' ? strings.profile.managedByDirectory : strings.profile.managedByProvider}</p>
      {:else}
        <div class="actions">
          <button type="submit" class="primary" disabled={busy}>{strings.profile.save}</button>
        </div>
      {/if}
    </form>

    {#if app.mailEnabled}
      <div class="section" role="group" aria-label={strings.profile.pages.mail} hidden={page !== 'mail'}>
        {#if !app.user.email}<p class="hint">{strings.profile.mailNoAddress}</p>{/if}
        <label class="check">
          <input
            type="checkbox"
            checked={app.user.mailComments}
            disabled={busy || !app.user.email}
            onchange={(e) => void setMail('mailComments', e.currentTarget.checked)}
          />
          {strings.profile.mailComments}
        </label>
        <label class="check">
          <input
            type="checkbox"
            checked={app.user.mailShares}
            disabled={busy || !app.user.email}
            onchange={(e) => void setMail('mailShares', e.currentTarget.checked)}
          />
          {strings.profile.mailShares}
        </label>
        <label class="check">
          <input
            type="checkbox"
            checked={app.user.mailTasks}
            disabled={busy || !app.user.email}
            onchange={(e) => void setMail('mailTasks', e.currentTarget.checked, e.currentTarget.checked ? browserZone : undefined)}
          />
          {strings.profile.mailTasks}
        </label>
        {#if app.user.mailTasks}
          <p class="hint zone">
            {strings.profile.mailTasksZone(zone)}
            {#if browserZone && browserZone !== zone}
              <button type="button" class="link" disabled={busy} onclick={() => void setMail('mailTasks', true, browserZone)}>
                {strings.profile.useZone(browserZone)}
              </button>
            {/if}
          </p>
        {/if}
        <p class="hint">{strings.profile.mailSecurity}</p>
      </div>
    {/if}

    {#if pages.includes('security')}
    <div hidden={page !== 'security'}>
      <form class="section" onsubmit={changePassword}>
        <h3>{strings.profile.passwordTitle}</h3>
        <label for="pw-current">{strings.profile.current}</label>
        <input id="pw-current" type="password" bind:value={current} autocomplete="current-password" required />
        <label for="pw-new">{strings.profile.next}</label>
        <input id="pw-new" type="password" bind:value={next} autocomplete="new-password" minlength="10" required aria-describedby="pw-hint" />
        <span class="hint" id="pw-hint">{strings.profile.minLength}</span>
        <label for="pw-repeat">{strings.profile.repeat}</label>
        <input id="pw-repeat" type="password" bind:value={repeat} autocomplete="new-password" minlength="10" required />
        {#if pwError}<p class="error" role="alert">{pwError}</p>{/if}
        <div class="actions">
          <button type="submit" class="primary" disabled={busy || !current || next.length < 10}>{strings.profile.change}</button>
        </div>
      </form>
      {#if app.profilePage}<TwoFactorSection />{/if}
    </div>
    {/if}
    {#if app.profilePage}
      <div hidden={page !== 'tokens'}><TokensSection /></div>
    {/if}
    </div>
  {/if}
</dialog>

<style>
  dialog {
    width: min(94vw, 720px);
    height: min(88vh, 620px);
    padding: 0;
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: var(--bg-raised);
    color: var(--text);
    box-shadow: var(--shadow), 0 24px 64px rgb(0 0 0 / 0.2);
  }
  dialog::backdrop {
    background: var(--scrim);
  }
  dialog[open] {
    display: grid;
    grid-template-columns: 224px minmax(0, 1fr);
  }
  [hidden] {
    display: none !important;
  }
  nav {
    padding: 18px 0;
    overflow: auto;
    border-right: 1px solid var(--line);
    background: var(--bg-sunken);
  }
  .me {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0 20px 16px;
  }
  .names {
    display: grid;
    min-width: 0;
  }
  .names > * {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .names strong {
    font-size: var(--text-sm);
  }
  nav .r {
    flex-wrap: nowrap;
    align-items: center;
    min-height: 34px;
  }
  .content {
    overflow: auto;
  }
  header {
    display: flex;
    position: sticky;
    z-index: 1;
    top: 0;
    align-items: center;
    justify-content: space-between;
    padding: 14px 14px 10px 20px;
    background: var(--bg-raised);
  }
  /* Phones: the pages are a row of icons, the open one with its name below. */
  @media (max-width: 640px) {
    dialog[open] {
      grid-template-rows: auto minmax(0, 1fr);
      grid-template-columns: minmax(0, 1fr);
    }
    nav {
      display: flex;
      justify-content: space-between;
      padding: 10px 12px;
      border-right: 0;
      border-bottom: 1px solid var(--line);
    }
    .me {
      display: none;
    }
    nav .r {
      flex: none;
      justify-content: center;
      width: 48px;
      height: 40px;
      margin: 0;
    }
    nav .r-name {
      display: none;
    }
  }
  h2 {
    font-size: var(--text-lg);
    font-weight: 600;
  }
  h3 {
    margin: 0 0 4px;
    font-size: 13px;
    font-weight: 600;
    color: var(--text-muted);
  }
  .icon-btn {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
  }
  .section {
    display: flex;
    flex-direction: column;
    padding: 16px 20px 18px;
  }
  .section + .section {
    border-top: 1px solid var(--line);
  }
  .who {
    display: flex;
    flex-direction: column;
    margin: 0 0 4px;
  }
  .muted,
  .hint {
    color: var(--text-muted);
    font-size: var(--text-xs);
  }
  .hint {
    margin-top: 4px;
  }
  label {
    margin: 12px 0 6px;
    font-size: var(--text-sm);
    font-weight: 550;
  }
  input:not([type='checkbox']) {
    height: 38px;
    padding: 0 var(--space-3);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--bg);
    color: var(--text);
    font: inherit;
  }
  input:not([type='checkbox']):focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
    border-color: transparent;
  }
  label.check {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
    margin: 8px 0 0;
    font-weight: 400;
    cursor: pointer;
  }
  label.check input {
    margin: 3px 0 0;
    accent-color: var(--accent);
  }
  .zone {
    margin-left: calc(13px + var(--space-2));
  }
  .link {
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--accent);
    font: inherit;
    cursor: pointer;
  }
  .link:hover {
    text-decoration: underline;
  }
  .error {
    margin: 8px 0 0;
    color: var(--err);
    font-size: var(--text-sm);
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    margin-top: 16px;
  }
  .primary {
    height: 36px;
    padding: 0 var(--space-4);
    border: 0;
    border-radius: var(--radius-sm);
    background: var(--accent);
    color: var(--on-accent);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .primary:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
</style>
