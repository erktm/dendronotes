<script lang="ts">
  // The soma's settings: what it shows, templates and daily notes (the same for
  // everyone with access; editors change them). Loaded with the settings dialog.
  import { onMount } from 'svelte'
  import { app } from '../lib/state/app.svelte'
  import { putSettings, type SomaSettings } from '../lib/api/settings'
  import { dailyPath, dailyProblem, templateLabel } from '../lib/daily'
  import { errorMessage } from '../lib/errors'
  import { strings } from '../lib/strings'

  /** What the form saves; the switches above it work at once. */
  type NotesSettings = Omit<SomaSettings, 'tasks' | 'calendar'>

  let form = $state<NotesSettings>({ ...app.somaSettings })
  /** Someone typed: settings loaded meanwhile no longer replace the form. */
  let touched = $state(false)
  let saving = $state(false)

  const editable = $derived(app.can.organize)
  const trimmed = $derived<NotesSettings>({
    templatesFolder: form.templatesFolder.trim().replace(/^\/+|\/+$/g, ''),
    dailyFolder: form.dailyFolder.trim().replace(/^\/+|\/+$/g, ''),
    dailyFormat: form.dailyFormat.trim(),
    dailyTemplate: form.dailyTemplate,
  })
  const changed = $derived((Object.keys(trimmed) as (keyof NotesSettings)[]).some((k) => trimmed[k] !== app.somaSettings[k]))
  const preview = $derived.by(() => {
    if (!trimmed.dailyFormat) return ''
    const today = new Date()
    const s = { ...app.somaSettings, ...trimmed }
    return dailyProblem(s, today) ?? strings.settings.dailyPreview(dailyPath(s, today))
  })
  // The current template stays selectable even if it is elsewhere or gone.
  const choices = $derived(
    form.dailyTemplate && !app.templates.includes(form.dailyTemplate) ? [...app.templates, form.dailyTemplate] : app.templates,
  )

  let top: HTMLElement | undefined = $state()

  onMount(() => {
    void app.loadSettings()
    if (app.settingsAtSoma) top?.scrollIntoView({ block: 'start' })
  })

  const views = [
    { key: 'tasks', label: strings.settings.showTasks, desc: strings.settings.showTasksDesc },
    { key: 'calendar', label: strings.settings.showCalendar, desc: strings.settings.showCalendarDesc },
  ] as const

  async function show(key: 'tasks' | 'calendar', input: HTMLInputElement) {
    try {
      app.setSettings(await putSettings({ [key]: input.checked }))
    } catch (err) {
      input.checked = app.somaSettings[key]
      app.toast(errorMessage(err))
    }
  }

  $effect(() => {
    const s = app.somaSettings
    if (!touched) form = { ...s }
  })

  async function save(e: SubmitEvent) {
    e.preventDefault()
    if (!editable || !changed || saving) return
    saving = true
    try {
      app.setSettings(await putSettings(trimmed))
      touched = false
      app.toast(strings.settings.savedSoma, 'info')
    } catch (err) {
      app.toast(errorMessage(err))
    } finally {
      saving = false
    }
  }
</script>

<section aria-labelledby="settings-soma-shows" bind:this={top}>
  <h3 id="settings-soma-shows">{strings.settings.somaShows}</h3>
  <p class="note">
    {strings.settings.somaShowsDesc(app.soma?.name ?? '')}
    {#if !editable}{strings.settings.somaNotesReadOnly}{/if}
  </p>
  {#each views as v (v.key)}
    <div class="setting">
      <label class="name" for="set-soma-{v.key}">{v.label}<span class="desc">{v.desc}</span></label>
      <input
        id="set-soma-{v.key}"
        class="switch"
        type="checkbox"
        role="switch"
        checked={app.somaSettings[v.key]}
        disabled={!editable}
        onchange={(e) => void show(v.key, e.currentTarget)}
      />
    </div>
  {/each}
</section>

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
    scroll-margin-top: 56px;
  }
  section:last-of-type {
    border-bottom: 1px solid var(--line);
  }
  .setting {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 10px 0;
  }
  h3 {
    margin: 0 0 4px;
    font-size: 13px;
    font-weight: 600;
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
  .field input,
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
  .field input:disabled,
  select:disabled {
    background: var(--bg-sunken);
    color: var(--text-muted);
  }
  .field input:focus-visible,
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
