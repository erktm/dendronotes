<script lang="ts">
  // The soma's settings for templates and daily notes (the same for everyone
  // with access; editors change them). Loaded with the settings dialog.
  import { onMount } from 'svelte'
  import { app } from '../lib/state/app.svelte'
  import { putSettings, type SomaSettings } from '../lib/api/settings'
  import { dailyPath, dailyProblem, templateLabel } from '../lib/daily'
  import { errorMessage } from '../lib/errors'
  import { strings } from '../lib/strings'

  let form = $state<SomaSettings>({ ...app.somaSettings })
  /** Someone typed: settings loaded meanwhile no longer replace the form. */
  let touched = $state(false)
  let saving = $state(false)

  const editable = $derived(app.can.organize)
  const trimmed = $derived<SomaSettings>({
    templatesFolder: form.templatesFolder.trim().replace(/^\/+|\/+$/g, ''),
    dailyFolder: form.dailyFolder.trim().replace(/^\/+|\/+$/g, ''),
    dailyFormat: form.dailyFormat.trim(),
    dailyTemplate: form.dailyTemplate,
  })
  const changed = $derived((Object.keys(trimmed) as (keyof SomaSettings)[]).some((k) => trimmed[k] !== app.somaSettings[k]))
  const preview = $derived.by(() => {
    if (!trimmed.dailyFormat) return ''
    const today = new Date()
    return dailyProblem(trimmed, today) ?? strings.settings.dailyPreview(dailyPath(trimmed, today))
  })
  // The current template stays selectable even if it is elsewhere or gone.
  const choices = $derived(
    form.dailyTemplate && !app.templates.includes(form.dailyTemplate) ? [...app.templates, form.dailyTemplate] : app.templates,
  )

  onMount(() => void app.loadSettings())

  $effect(() => {
    const s = app.somaSettings
    if (!touched) form = { ...s }
  })

  async function save(e: SubmitEvent) {
    e.preventDefault()
    if (!editable || !changed || saving) return
    saving = true
    try {
      app.somaSettings = await putSettings(trimmed)
      touched = false
      app.toast(strings.settings.savedSoma, 'info')
    } catch (err) {
      app.toast(errorMessage(err))
    } finally {
      saving = false
    }
  }
</script>

<section aria-labelledby="settings-soma-notes">
  <h3 id="settings-soma-notes">{strings.settings.somaNotes}</h3>
  <p class="note">
    {strings.settings.somaNotesDesc(app.soma?.name ?? '')}
    {#if !editable}{strings.settings.somaNotesReadOnly}{/if}
  </p>
  <form onsubmit={save} oninput={() => (touched = true)}>
    <label class="field">
      <span class="name">{strings.settings.templatesFolder}<span class="desc">{strings.settings.templatesFolderDesc}</span></span>
      <input type="text" bind:value={form.templatesFolder} disabled={!editable} spellcheck="false" autocomplete="off" />
    </label>
    <label class="field">
      <span class="name">{strings.settings.dailyFolder}<span class="desc">{strings.settings.dailyFolderDesc}</span></span>
      <input
        type="text"
        bind:value={form.dailyFolder}
        disabled={!editable}
        placeholder={strings.tree.topLevel}
        spellcheck="false"
        autocomplete="off"
      />
    </label>
    <label class="field">
      <span class="name">{strings.settings.dailyFormat}<span class="desc">{strings.settings.dailyFormatDesc}</span></span>
      <input type="text" bind:value={form.dailyFormat} disabled={!editable} spellcheck="false" autocomplete="off" />
      {#if preview}<span class="preview">{preview}</span>{/if}
    </label>
    <label class="field">
      <span class="name">{strings.settings.dailyTemplate}</span>
      <select bind:value={form.dailyTemplate} disabled={!editable} onchange={() => (touched = true)}>
        <option value="">{strings.settings.noTemplate}</option>
        {#each choices as t (t)}
          <option value={t}>
            {app.templates.includes(t) ? templateLabel(app.somaSettings, t) : strings.settings.missingTemplate(t)}
          </option>
        {/each}
      </select>
    </label>
    {#if editable}
      <div class="actions">
        <button type="submit" class="button" disabled={!changed || saving}>{strings.settings.saveSoma}</button>
      </div>
    {/if}
  </form>
</section>

<style>
  section {
    padding: 14px 20px 6px;
    border-top: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
  }
  h3 {
    margin: 0 0 4px;
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-muted);
  }
  .note {
    margin: 4px 0 6px;
    color: var(--text-muted);
    font-size: 13px;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px 0;
  }
  .name {
    font-size: 14px;
    font-weight: 550;
  }
  .desc {
    display: block;
    margin-top: 2px;
    color: var(--text-muted);
    font-size: 12.5px;
    font-weight: 400;
  }
  input,
  select {
    height: 32px;
    padding: 0 10px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--bg);
    color: var(--text);
    font: inherit;
    font-size: 13.5px;
  }
  input:disabled,
  select:disabled {
    background: var(--bg-sunken);
    color: var(--text-muted);
  }
  input:focus-visible,
  select:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
  }
  .preview {
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 12px;
    overflow-wrap: anywhere;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    padding: 4px 0 12px;
  }
  .button {
    height: 32px;
    padding: 0 14px;
    border: 0;
    border-radius: var(--radius-sm);
    background: var(--accent);
    color: var(--on-accent);
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }
  .button:disabled {
    opacity: 0.5;
    cursor: default;
  }
</style>
