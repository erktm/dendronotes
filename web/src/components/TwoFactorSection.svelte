<script lang="ts">
  import { app } from '../lib/state/app.svelte'
  import * as api from '../lib/api/soma'
  import type { TwoFactorSetup, TwoFactorState } from '../lib/api/soma'
  import { errorMessage } from '../lib/errors'
  import { focusOnMount } from '../lib/actions'
  import { stamp } from '../lib/time'
  import { strings } from '../lib/strings'

  const t = strings.profile

  // idle: the state; password: before a setup; scan: QR code and first code;
  // confirm: password and code to turn it off or make new codes; codes: the
  // recovery codes, shown once.
  type Step = 'idle' | 'password' | 'scan' | 'confirm' | 'codes'

  let tf = $state.raw<TwoFactorState | null>(null)
  let step = $state<Step>('idle')
  let action = $state<'off' | 'codes'>('off')
  let password = $state('')
  let code = $state('')
  let setup = $state.raw<TwoFactorSetup | null>(null)
  let codes = $state.raw<string[]>([])
  let busy = $state(false)
  let error = $state('')

  async function load() {
    try {
      tf = await api.twoFactor()
    } catch (err) {
      app.toast(errorMessage(err))
    }
  }
  $effect(() => {
    void load()
  })

  function go(next: Step) {
    step = next
    password = code = error = ''
  }

  function setFlag(on: boolean) {
    if (app.user) app.setUser({ ...app.user, twoFactor: on })
  }

  async function run(fn: () => Promise<void>) {
    if (busy) return
    busy = true
    error = ''
    try {
      await fn()
    } catch (err) {
      error = errorMessage(err)
      code = ''
    } finally {
      busy = false
    }
  }

  const start = (e: SubmitEvent) => {
    e.preventDefault()
    void run(async () => {
      setup = await api.startTwoFactor(password)
      go('scan')
    })
  }

  const enable = (e: SubmitEvent) => {
    e.preventDefault()
    void run(async () => {
      codes = (await api.enableTwoFactor(code)).recoveryCodes
      setup = null
      setFlag(true)
      app.toast(t.twoFactorEnabled, 'info')
      go('codes')
      await load()
    })
  }

  const confirm = (e: SubmitEvent) => {
    e.preventDefault()
    void run(async () => {
      if (action === 'off') {
        await api.disableTwoFactor(password, code)
        setFlag(false)
        app.toast(t.twoFactorDisabled, 'info')
        go('idle')
      } else {
        codes = (await api.newRecoveryCodes(password, code)).recoveryCodes
        go('codes')
      }
      await load()
    })
  }

  function cancel() {
    setup = null
    codes = []
    go('idle')
  }

  function ask(a: 'off' | 'codes') {
    action = a
    go('confirm')
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      app.toast(t.copied, 'info')
    } catch {
      // the text is selectable as well
    }
  }

  // The key in groups of four, as apps show it.
  const key = $derived(setup ? (setup.secret.match(/.{1,4}/g) ?? []).join(' ') : '')
</script>

{#if tf && (tf.available || tf.on)}
  <section class="section" aria-labelledby="two-factor-title">
    <h3 id="two-factor-title">{t.twoFactorTitle}</h3>

    {#if step === 'codes'}
      <div class="created" role="status">
        <strong>{t.twoFactorCodesTitle}</strong>
        <p>{t.twoFactorCodesText}</p>
        <ul class="codes">
          {#each codes as c (c)}<li>{c}</li>{/each}
        </ul>
        <div class="actions">
          <button type="button" class="btn" onclick={() => void copy(codes.join('\n'))}>{t.twoFactorCopyCodes}</button>
          <button type="button" class="primary" onclick={cancel}>{t.twoFactorDone}</button>
        </div>
      </div>
    {:else if step === 'scan' && setup}
      <p class="hint">{t.twoFactorScan}</p>
      <svg class="qr" viewBox="0 0 {setup.qr.size} {setup.qr.size}" role="img" aria-label={t.twoFactorQR}>
        <rect class="qr-paper" width={setup.qr.size} height={setup.qr.size} />
        <path class="qr-ink" d={setup.qr.path} />
      </svg>
      <span class="label">{t.twoFactorKey}</span>
      <div class="copyrow">
        <input readonly value={key} aria-label={t.twoFactorKey} onfocus={(e) => e.currentTarget.select()} />
        <button type="button" class="btn" onclick={() => void copy(setup?.secret ?? '')}>{t.twoFactorCopyKey}</button>
      </div>
      <form onsubmit={enable}>
        <label for="two-factor-first">{t.twoFactorAppCode}</label>
        <input
          id="two-factor-first"
          type="text"
          inputmode="numeric"
          autocomplete="one-time-code"
          maxlength="8"
          bind:value={code}
          required
        />
        {#if error}<p class="error" role="alert">{error}</p>{/if}
        <div class="actions">
          <button type="button" class="btn" onclick={cancel}>{t.twoFactorCancel}</button>
          <button type="submit" class="primary" disabled={busy || !code.trim()}>{t.twoFactorEnable}</button>
        </div>
      </form>
    {:else if step === 'password'}
      <form onsubmit={start}>
        <p class="hint">{t.twoFactorPasswordText}</p>
        <label for="two-factor-password">{t.twoFactorPassword}</label>
        <input id="two-factor-password" type="password" autocomplete="current-password" bind:value={password} use:focusOnMount required />
        {#if error}<p class="error" role="alert">{error}</p>{/if}
        <div class="actions">
          <button type="button" class="btn" onclick={cancel}>{t.twoFactorCancel}</button>
          <button type="submit" class="primary" disabled={busy || !password}>{t.twoFactorContinue}</button>
        </div>
      </form>
    {:else if step === 'confirm'}
      <form onsubmit={confirm}>
        <p class="hint">{t.twoFactorConfirmText}</p>
        <label for="two-factor-confirm-password">{t.twoFactorPassword}</label>
        <input
          id="two-factor-confirm-password"
          type="password"
          autocomplete="current-password"
          bind:value={password}
          use:focusOnMount
          required
        />
        <label for="two-factor-confirm-code">{t.twoFactorCodeOrRecovery}</label>
        <input id="two-factor-confirm-code" type="text" autocomplete="one-time-code" maxlength="32" bind:value={code} required />
        {#if error}<p class="error" role="alert">{error}</p>{/if}
        <div class="actions">
          <button type="button" class="btn" onclick={cancel}>{t.twoFactorCancel}</button>
          <button type="submit" class="primary" class:danger={action === 'off'} disabled={busy || !password || !code.trim()}>
            {action === 'off' ? t.twoFactorDisable : t.twoFactorMakeCodes}
          </button>
        </div>
      </form>
    {:else if tf.on}
      <p class="hint">{t.twoFactorOnText(tf.since ? stamp(tf.since) : '')}</p>
      <p class="hint" class:warn={tf.recoveryCodes < 3}>{t.twoFactorCodesLeft(tf.recoveryCodes)}</p>
      <div class="actions">
        <button type="button" class="btn" onclick={() => ask('codes')}>{t.twoFactorNewCodes}</button>
        <button type="button" class="btn" onclick={() => ask('off')}>{t.twoFactorTurnOff}</button>
      </div>
    {:else}
      <p class="hint">{t.twoFactorOffText}</p>
      <div class="actions">
        <button type="button" class="primary" onclick={() => go('password')}>{t.twoFactorTurnOn}</button>
      </div>
    {/if}
  </section>
{/if}

<style>
  .section {
    display: flex;
    flex-direction: column;
    padding: 16px 20px 18px;
    border-top: 1px solid var(--line);
  }
  h3 {
    margin: 0 0 4px;
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-muted);
  }
  .hint {
    margin: 4px 0 0;
    color: var(--text-muted);
    font-size: var(--text-xs);
  }
  .hint.warn {
    color: var(--warn-text);
  }
  form {
    display: flex;
    flex-direction: column;
  }
  label,
  .label {
    margin: 12px 0 6px;
    font-size: var(--text-sm);
    font-weight: 550;
  }
  input {
    height: 36px;
    padding: 0 var(--space-3);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--bg);
    color: var(--text);
    font: inherit;
  }
  input:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
    border-color: transparent;
  }
  .qr {
    align-self: center;
    width: 200px;
    height: 200px;
    margin-top: 12px;
    border-radius: var(--radius-sm);
    shape-rendering: crispEdges;
  }
  .qr-paper {
    fill: var(--qr-paper);
  }
  .qr-ink {
    fill: var(--qr-ink);
  }
  .copyrow {
    display: flex;
    gap: 6px;
  }
  .copyrow input {
    flex: 1;
    min-width: 0;
    font-family: var(--font-mono);
    font-size: 12px;
  }
  .created {
    margin-top: 6px;
    padding: 10px;
    border: 1px solid color-mix(in srgb, var(--ok) 50%, var(--line));
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--ok) 8%, transparent);
    font-size: var(--text-sm);
  }
  .created p {
    margin: 4px 0 0;
  }
  .codes {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 4px 12px;
    margin: 10px 0 0;
    padding: 0;
    list-style: none;
    font-family: var(--font-mono);
    font-size: 12.5px;
    user-select: all;
  }
  .error {
    margin: 8px 0 0;
    color: var(--err);
    font-size: var(--text-sm);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 12px;
  }
  .primary,
  .btn {
    height: 34px;
    padding: 0 12px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--bg-raised);
    color: var(--text);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 550;
    cursor: pointer;
  }
  .primary {
    border-color: transparent;
    background: var(--accent);
    color: var(--on-accent);
  }
  .primary.danger {
    background: var(--err);
    color: var(--bg-raised);
  }
  .primary:disabled {
    opacity: 0.55;
    cursor: default;
  }
</style>
