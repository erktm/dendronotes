<script lang="ts">
  import AboutLine from './AboutLine.svelte'
  import { closeOnBackdrop } from '../lib/actions'
  import Icon from './Icon.svelte'
  import { app } from '../lib/state/app.svelte'
  import { settings, type NoteFont, type ThemeChoice } from '../lib/state/settings.svelte'
  import { strings } from '../lib/strings'
  import DesignPreview from './DesignPreview.svelte'
  import { PALETTES } from '../lib/palettes'
  import { capabilities } from '../lib/roles'

  let dialog: HTMLDialogElement | undefined = $state()

  $effect(() => {
    if (!dialog) return
    if (app.settingsOpen && !dialog.open) dialog.showModal()
    else if (!app.settingsOpen && dialog.open) dialog.close()
  })

  const fonts: { value: NoteFont; label: string }[] = [
    { value: 'sans', label: strings.settings.sans },
    { value: 'serif', label: strings.settings.serif },
  ]
  const themes: { value: ThemeChoice; label: string }[] = [
    { value: 'system', label: strings.settings.system },
    { value: 'light', label: strings.settings.light },
    { value: 'dark', label: strings.settings.dark },
    { value: 'oled', label: strings.settings.oled },
  ]
  // Quick capture goes to somas where the account may change notes.
  const writable = $derived(app.somas.filter((s) => capabilities(s.role).write))
</script>

<dialog bind:this={dialog} use:closeOnBackdrop aria-labelledby="settings-title" onclose={() => (app.settingsOpen = app.settingsAtSoma = false)}>
  <header>
    <h2 id="settings-title">{strings.settings.title}</h2>
    <button type="button" class="icon-btn" aria-label={strings.settings.close} onclick={() => (app.settingsOpen = false)}>
      <Icon name="close" size={18} />
    </button>
  </header>

  <section aria-labelledby="settings-editor">
    <h3 id="settings-editor">{strings.settings.editor}</h3>
    <div class="setting">
      <label for="set-live">{strings.settings.livePreview}<span class="desc">{strings.settings.livePreviewDesc}</span></label>
      <input id="set-live" class="switch" type="checkbox" role="switch" bind:checked={settings.livePreview} />
    </div>
    <div class="setting">
      <label for="set-vim">{strings.settings.vim}<span class="desc">{strings.settings.vimDesc}</span></label>
      <input id="set-vim" class="switch" type="checkbox" role="switch" bind:checked={settings.vim} />
    </div>
    <div class="setting">
      <span class="name" id="set-font">{strings.settings.noteFont}</span>
      <div class="segmented" role="group" aria-labelledby="set-font">
        {#each fonts as f (f.value)}
          <button type="button" aria-pressed={settings.noteFont === f.value} onclick={() => (settings.noteFont = f.value)}>{f.label}</button>
        {/each}
      </div>
    </div>
  </section>

  <section aria-labelledby="settings-appearance">
    <h3 id="settings-appearance">{strings.settings.appearance}</h3>
    <div class="setting">
      <span class="name" id="set-theme">{strings.settings.theme}<span class="desc">{strings.settings.themeDesc}</span></span>
      <div class="segmented" role="group" aria-labelledby="set-theme">
        {#each themes as t (t.value)}
          <button type="button" aria-pressed={settings.theme === t.value} onclick={() => (settings.theme = t.value)}>{t.label}</button>
        {/each}
      </div>
    </div>
    <div class="setting">
      <span class="name" id="set-palette">{strings.settings.palette}<span class="desc">{strings.settings.paletteDesc}</span></span>
    </div>
    <div class="palettes" role="group" aria-labelledby="set-palette">
      {#each PALETTES as p (p)}
        <button
          type="button"
          class="palette"
          aria-pressed={settings.palette === p}
          title={strings.settings.palettes[p].desc}
          onclick={() => (settings.palette = p)}
        >
          <DesignPreview palette={p} />
          <span class="pname">{strings.settings.palettes[p].name}</span>
        </button>
      {/each}
    </div>
    <p class="note palette-desc">{strings.settings.palettes[settings.palette].desc}</p>
  </section>

  <section aria-labelledby="settings-files">
    <h3 id="settings-files">{strings.settings.files}</h3>
    <div class="setting">
      <label for="set-relink">{strings.settings.updateSynapses}<span class="desc">{strings.settings.updateSynapsesDesc}</span></label>
      <input id="set-relink" class="switch" type="checkbox" role="switch" bind:checked={settings.updateSynapses} />
    </div>
  </section>

  <section aria-labelledby="settings-capture">
    <h3 id="settings-capture">{strings.settings.capture}</h3>
    <p class="note">{strings.settings.captureDesc}</p>
    <div class="setting">
      <label for="set-inbox-soma">{strings.settings.inboxSoma}</label>
      <select id="set-inbox-soma" class="field" bind:value={settings.inboxSoma}>
        <option value="">{strings.settings.inboxLastSoma}</option>
        {#each writable as s (s.id)}
          <option value={s.id}>{s.name}</option>
        {/each}
      </select>
    </div>
    <div class="setting">
      <label for="set-inbox-note">{strings.settings.inboxNote}</label>
      <input
        id="set-inbox-note"
        class="field"
        type="text"
        bind:value={settings.inboxPath}
        placeholder={strings.settings.inboxPlaceholder}
        spellcheck="false"
        autocomplete="off"
      />
    </div>
  </section>

  {#if app.settingsOpen && app.soma}
    <!-- Loaded on demand: the main bundle is close to its limit. -->
    {#await import('./SomaNotesSettings.svelte') then m}
      <m.default />
    {/await}
  {/if}

  <section aria-labelledby="settings-soma">
    <h3 id="settings-soma">{strings.settings.soma}</h3>
    <p class="note">{strings.settings.stored}</p>
  </section>
  <AboutLine version={app.version} />
</dialog>

<style>
  dialog {
    width: min(480px, calc(100vw - 32px));
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: var(--bg-raised);
    color: var(--text);
    box-shadow: var(--shadow), 0 24px 64px rgb(0 0 0 / 0.2);
  }
  dialog::backdrop {
    background: var(--scrim);
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 16px 16px 20px;
    border-bottom: 1px solid var(--line);
  }
  h2 {
    font-size: var(--text-lg);
    font-weight: 600;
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
  .icon-btn:hover {
    background: var(--bg-hover);
  }
  section {
    padding: 14px 20px 6px;
  }
  section + section {
    border-top: 1px solid var(--line);
  }
  h3 {
    margin: 0 0 4px;
    font-size: 13px;
    font-weight: 600;
    color: var(--text-muted);
  }
  .setting {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 10px 0;
  }
  .setting label,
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
  .note {
    margin: 4px 0 14px;
    color: var(--text-muted);
    font-size: 13px;
  }
  .field {
    flex: none;
    width: 200px;
    height: 32px;
    padding: 0 var(--space-2);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--bg);
    color: var(--text);
    font: inherit;
    font-size: 13px;
  }
  .field:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
  }
  .segmented {
    display: inline-flex;
    flex: none;
    padding: 2px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--bg-sunken);
  }
  .segmented button {
    height: 28px;
    padding: 0 12px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--text-muted);
    font-size: 12.5px;
    font-weight: 550;
    cursor: pointer;
  }
  .segmented button[aria-pressed='true'] {
    background: var(--bg-raised);
    color: var(--text);
    box-shadow: var(--shadow);
  }
  .palettes {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
  }
  @media (max-width: 520px) {
    .palettes {
      grid-template-columns: 1fr 1fr;
    }
  }
  .palette {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 6px 6px 7px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: transparent;
    color: var(--text-muted);
    font: inherit;
    font-size: 12.5px;
    font-weight: 550;
    text-align: left;
    cursor: pointer;
  }
  .palette:hover {
    border-color: var(--line-strong);
    color: var(--text);
  }
  .palette[aria-pressed='true'] {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
    color: var(--text);
  }
  .palette:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }
  .pname {
    padding: 0 2px;
  }
  .palette-desc {
    margin: 8px 0 6px;
  }
</style>
