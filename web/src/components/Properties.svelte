<script lang="ts">
  // The note's properties (its YAML front matter) as a form, as Obsidian
  // shows them: in the editor above the text, and in the reading view.
  // Every change is one edit of the note's text (see lib/frontmatter.ts).
  import { tick } from 'svelte'
  import Icon, { type IconName } from './Icon.svelte'
  import ContextMenu, { type MenuItem } from './ContextMenu.svelte'
  import { convertValue, PROPERTY_TYPES, type Property, type PropertyEdit, type PropertyType } from '../lib/frontmatter'
  import type { PropertiesModel } from '../lib/properties.svelte'
  import { splitWikiTarget, synapseLabel } from '../lib/synapses'
  import { focusOnMount } from '../lib/actions'
  import { strings } from '../lib/strings'

  /** inEditor: the editor shows the YAML itself, so in text mode only the header is drawn here. */
  let { model, inEditor = false }: { model: PropertiesModel; inEditor?: boolean } = $props()

  const s = strings.properties
  const ICONS: Record<Property['type'], IconName> = {
    text: 'text',
    list: 'list-bullet',
    number: 'number',
    checkbox: 'task',
    date: 'calendar',
    datetime: 'clock',
    yaml: 'code',
  }
  const LIST_LIKE_TAGS = new Set(['tags', 'tag'])

  const properties = $derived(model.fm?.properties ?? null)
  const unreadable = $derived(model.fm !== null && properties === null)
  const asForm = $derived(!unreadable && !model.asText)

  let root: HTMLElement | undefined = $state()
  /** The type menu: for a property, or (key null) for the new one. */
  let menu = $state<{ x: number; y: number; key: string | null } | null>(null)
  let newKey = $state('')
  let newType = $state<PropertyType>('text')
  let newError = $state('')

  function change(edit: PropertyEdit): boolean {
    const ok = model.apply(edit)
    if (!ok && !model.readOnly) model.actions.toast?.(edit.kind === 'rename' ? s.taken(edit.to.trim()) : s.invalid)
    return ok
  }

  const set = (p: Property, type: PropertyType, value: string | boolean | readonly string[]) =>
    change({ kind: 'set', key: p.key, type, value })

  function rename(p: Property, to: string): boolean {
    if (!to.trim() || to.trim() === p.key) return false
    const ok = change({ kind: 'rename', key: p.key, to })
    const hint = model.hints.get(p.key)
    if (ok && hint) {
      model.hints.delete(p.key)
      model.hints.set(to.trim(), hint)
    }
    return ok
  }

  function changeType(p: Property, to: PropertyType) {
    model.hints.set(p.key, to)
    if (model.typeOf(p) === to && p.type !== 'yaml') return
    const value = convertValue(p, to)
    // Nothing to write for an empty value: YAML keeps no type for it.
    if (p.empty && value === '') return
    set(p, to, value)
  }

  // --- Inputs that keep what is typed while the note changes elsewhere -------

  /** Shows a value, and hands it back when it was changed (Enter, leaving the field). */
  function field(node: HTMLInputElement, opts: { value: string; commit: (v: string) => boolean }) {
    let o = opts
    const show = () => {
      if (document.activeElement !== node) node.value = o.value
    }
    const onchange = () => {
      if (node.value !== o.value && !o.commit(node.value)) node.value = o.value
    }
    const onkeydown = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        node.blur()
      } else if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        node.value = o.value
        node.blur()
      }
    }
    const onblur = () => queueMicrotask(show)
    node.value = o.value
    node.addEventListener('change', onchange)
    node.addEventListener('keydown', onkeydown)
    node.addEventListener('blur', onblur)
    return {
      update(next: typeof opts) {
        o = next
        show()
      },
      destroy() {
        node.removeEventListener('change', onchange)
        node.removeEventListener('keydown', onkeydown)
        node.removeEventListener('blur', onblur)
      },
    }
  }

  // --- Lists ----------------------------------------------------------------

  const isTags = (p: Property) => LIST_LIKE_TAGS.has(p.key.toLowerCase())

  function addItem(p: Property, input: HTMLInputElement) {
    let item = input.value.trim()
    if (isTags(p)) item = item.replace(/^#+/, '')
    input.value = ''
    if (!item || p.items.includes(item)) return
    set(p, 'list', [...p.items, item])
  }

  function itemKeydown(p: Property, e: KeyboardEvent) {
    const input = e.currentTarget as HTMLInputElement
    if (e.key === 'Enter' || (e.key === ',' && isTags(p))) {
      e.preventDefault()
      addItem(p, input)
    } else if (e.key === 'Backspace' && input.value === '' && p.items.length > 0) {
      e.preventDefault()
      set(p, 'list', p.items.slice(0, -1))
    } else if (e.key === 'Escape') {
      e.stopPropagation()
      input.value = ''
      input.blur()
    }
  }

  /** A value that is a synapse ([[Note]]): where it points and what it shows. */
  function synapseOf(value: string): { target: string; label: string } | null {
    const m = /^\[\[([^[\]\n]+)\]\]$/.exec(value.trim())
    if (!m || !model.actions.openSynapse) return null
    const parts = splitWikiTarget(m[1]!)
    if (!parts.target || !model.actions.resolve?.(parts.target)) return null
    return { target: parts.target, label: synapseLabel(parts) }
  }

  // --- New properties -------------------------------------------------------

  function cancelNew() {
    newKey = ''
    newType = 'text'
    newError = ''
    model.stopAdding()
  }

  function commitNew() {
    const key = newKey.trim()
    if (!key) return cancelNew()
    if (properties?.some((p) => p.key === key)) {
      newError = s.taken(key)
      return
    }
    const value = newType === 'checkbox' ? false : newType === 'list' ? [] : ''
    if (!model.apply({ kind: 'add', key, type: newType, value })) {
      newError = s.invalid
      return
    }
    model.hints.set(key, newType)
    model.focusKey = key
    cancelNew()
  }

  function newKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter') {
      e.preventDefault()
      commitNew()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      cancelNew()
    }
  }

  function newBlur() {
    // Choosing the type moves the focus to the menu; the row stays open.
    if (menu?.key === null) return
    if (!newKey.trim()) cancelNew()
    else commitNew()
  }

  // A new property: its value takes the focus.
  $effect(() => {
    const key = model.focusKey
    if (key === null || !root || !properties?.some((p) => p.key === key)) return
    void tick().then(() => {
      const el = root?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"] [data-value]`)
      el?.focus()
      model.focusKey = null
    })
  })

  // --- Type menu --------------------------------------------------------------

  function openMenu(e: MouseEvent, key: string | null) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    menu = { x: r.left, y: r.bottom + 4, key }
  }

  const menuItems = $derived.by((): MenuItem[] => {
    if (!menu) return []
    const key = menu.key
    const p = key === null ? null : properties?.find((x) => x.key === key)
    const current = p ? model.typeOf(p) : newType
    return PROPERTY_TYPES.map((t) => ({
      label: s.types[t],
      icon: ICONS[t],
      checked: current === t,
      action: () => {
        menu = null
        if (p) changeType(p, t)
        else {
          newType = t
          void tick().then(() => root?.querySelector<HTMLInputElement>('.new .key')?.focus())
        }
      },
    }))
  })

  function closeMenu() {
    const wasNew = menu?.key === null
    menu = null
    if (wasNew) void tick().then(() => root?.querySelector<HTMLInputElement>('.new .key')?.focus())
  }
</script>

<section class="properties" class:in-editor={inEditor} class:as-text={!asForm} aria-label={s.label} bind:this={root}>
  {#if model.fm || model.adding}
    <div class="head">
      <span class="title">{s.label}</span>
      {#if unreadable}
        <span class="notice">{s.unreadable}</span>
      {:else if model.actions.setText && model.fm}
        <button type="button" class="toggle" onclick={() => model.actions.setText?.(!model.asText)}>
          <Icon name={model.asText ? 'list-bullet' : 'code'} size={14} />
          {model.asText ? s.showForm : s.showText}
        </button>
      {/if}
    </div>
  {/if}

  {#if !asForm}
    {#if !inEditor && model.fm}
      <pre class="yaml">{model.fm.yaml}</pre>
    {/if}
  {:else}
    {#each properties ?? [] as p (p.key)}
      {@const type = model.typeOf(p)}
      <div class="row" data-key={p.key}>
        <div class="name">
          {#if model.readOnly}
            <span class="type" title={s.types[type]}><Icon name={ICONS[type]} size={15} /></span>
            <span class="key">{p.key}</span>
          {:else}
            <button
              type="button"
              class="type"
              title={`${s.typeOf(p.key)}: ${s.types[type]}`}
              aria-label={`${s.typeOf(p.key)}: ${s.types[type]}`}
              onclick={(e) => openMenu(e, p.key)}
            >
              <Icon name={ICONS[type]} size={15} />
            </button>
            <input class="key" type="text" spellcheck="false" autocomplete="off" aria-label={s.nameLabel} use:field={{ value: p.key, commit: (v) => rename(p, v) }} />
          {/if}
        </div>

        <div class="value">
          {#if type === 'yaml'}
            <pre class="yaml inline" title={s.yamlHint}>{p.text}</pre>
          {:else if type === 'checkbox'}
            <input
              class="check"
              type="checkbox"
              data-value
              checked={p.checked}
              disabled={model.readOnly}
              aria-label={s.valueLabel(p.key)}
              onchange={(e) => {
                if (!set(p, 'checkbox', e.currentTarget.checked)) e.currentTarget.checked = p.checked
              }}
            />
          {:else if type === 'list'}
            <div class="chips">
              {#each p.items as item, i (i)}
                {@const link = synapseOf(item)}
                <span class="chip" class:tag={isTags(p)}>
                  {#if link}
                    <button type="button" class="chip-text link" title={s.openSynapse(link.label)} onclick={() => model.actions.openSynapse?.(link.target)}>{link.label}</button>
                  {:else if isTags(p) && model.actions.searchTag}
                    <button type="button" class="chip-text link" title={s.searchTag(item)} onclick={() => model.actions.searchTag?.(item)}>{item}</button>
                  {:else}
                    <span class="chip-text">{item}</span>
                  {/if}
                  {#if !model.readOnly}
                    <button type="button" class="chip-x" aria-label={s.removeItem(item)} onclick={() => set(p, 'list', p.items.filter((_, j) => j !== i))}>
                      <Icon name="close" size={12} />
                    </button>
                  {/if}
                </span>
              {/each}
              {#if !model.readOnly}
                <input
                  class="chip-input"
                  type="text"
                  data-value
                  autocomplete="off"
                  placeholder={p.items.length ? '' : s.addItem}
                  aria-label={s.valueLabel(p.key)}
                  onkeydown={(e) => itemKeydown(p, e)}
                  onblur={(e) => addItem(p, e.currentTarget)}
                />
              {:else if p.items.length === 0}
                <span class="muted">{s.empty}</span>
              {/if}
            </div>
          {:else if model.readOnly}
            {@const link = type === 'text' ? synapseOf(p.text) : null}
            {#if link}
              <button type="button" class="text-link" title={s.openSynapse(link.label)} onclick={() => model.actions.openSynapse?.(link.target)}>{link.label}</button>
            {:else}
              <span class="text" class:muted={p.empty}>{p.empty ? s.empty : p.text}</span>
            {/if}
          {:else}
            <input
              class="input"
              type={type === 'number' ? 'number' : type === 'date' ? 'date' : type === 'datetime' ? 'datetime-local' : 'text'}
              step={type === 'number' ? 'any' : undefined}
              data-value
              autocomplete="off"
              placeholder={s.empty}
              aria-label={s.valueLabel(p.key)}
              use:field={{ value: p.empty ? '' : p.text, commit: (v) => set(p, type, v) }}
            />
          {/if}
        </div>

        {#if !model.readOnly}
          <button type="button" class="remove" title={s.remove(p.key)} aria-label={s.remove(p.key)} onclick={() => change({ kind: 'remove', key: p.key })}>
            <Icon name="close" size={14} />
          </button>
        {/if}
      </div>
    {/each}

    {#if model.adding}
      <div class="row new">
        <div class="name">
          <button
            type="button"
            class="type"
            title={`${s.types[newType]}`}
            aria-label={`${s.typeOf(newKey || s.namePlaceholder)}: ${s.types[newType]}`}
            onmousedown={(e) => e.preventDefault()}
            onclick={(e) => openMenu(e, null)}
          >
            <Icon name={ICONS[newType]} size={15} />
          </button>
          <input
            class="key"
            type="text"
            spellcheck="false"
            autocomplete="off"
            placeholder={s.namePlaceholder}
            aria-label={s.nameLabel}
            bind:value={newKey}
            oninput={() => (newError = '')}
            onkeydown={newKeydown}
            onblur={newBlur}
            use:focusOnMount
          />
        </div>
        <div class="value">
          {#if newError}<span class="error" role="alert">{newError}</span>{/if}
        </div>
      </div>
    {:else if !model.readOnly && model.fm}
      <button type="button" class="add" onclick={() => model.startAdding()}>
        <Icon name="plus" size={15} />
        {s.add}
      </button>
    {/if}
  {/if}
</section>

{#if menu}
  <ContextMenu x={menu.x} y={menu.y} items={menuItems} onclose={closeMenu} />
{/if}

<style>
  .properties {
    margin: 0 0 1.4em;
    color: var(--text);
    font-family: var(--font-ui);
    font-size: var(--text-sm);
    line-height: 1.45;
    white-space: normal;
  }
  /* In the editor the YAML lines follow right below. */
  .properties.in-editor.as-text {
    margin-bottom: var(--space-1);
  }
  .head {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 26px;
    margin-bottom: var(--space-1);
    color: var(--text-muted);
  }
  .title {
    font-weight: 600;
  }
  .notice {
    color: var(--text-faint);
  }
  .toggle {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    margin-left: auto;
    padding: 2px 8px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text-faint);
    font: inherit;
    font-size: var(--text-xs);
    cursor: pointer;
  }
  .toggle:hover,
  .toggle:focus-visible {
    background: var(--bg-hover);
    color: var(--text);
    outline: none;
  }

  .row {
    display: grid;
    grid-template-columns: minmax(8em, 11em) minmax(0, 1fr) 26px;
    align-items: start;
    gap: var(--space-2);
    padding: 1px 0;
    border-radius: var(--radius-sm);
  }
  .name {
    display: flex;
    align-items: center;
    min-width: 0;
    min-height: 28px;
    gap: 2px;
    color: var(--text-muted);
  }
  .type {
    display: grid;
    flex: none;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text-faint);
  }
  button.type {
    cursor: pointer;
  }
  button.type:hover,
  button.type:focus-visible {
    background: var(--bg-hover);
    color: var(--text);
    outline: none;
  }
  .key {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  input.key,
  .input,
  .chip-input {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    height: 28px;
    padding: 0 6px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: inherit;
    font: inherit;
  }
  input.key:hover,
  .input:hover {
    background: var(--bg-hover);
  }
  input.key:focus,
  .input:focus,
  .chip-input:focus {
    border-color: var(--line-strong);
    background: var(--bg-raised);
    outline: none;
  }
  .input::placeholder,
  .chip-input::placeholder,
  input.key::placeholder {
    color: var(--text-faint);
  }
  .value {
    display: flex;
    align-items: center;
    min-width: 0;
    min-height: 28px;
  }
  .text {
    padding: 0 7px;
    overflow-wrap: anywhere;
  }
  .muted {
    color: var(--text-faint);
  }
  .check {
    width: 15px;
    height: 15px;
    margin: 0 7px;
    accent-color: var(--accent);
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    width: 100%;
    min-height: 28px;
    padding: 2px 0 2px 4px;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    padding: 1px 2px 1px 8px;
    border-radius: 999px;
    background: var(--accent-soft);
    color: var(--text);
    line-height: 20px;
  }
  .chip.tag {
    color: var(--accent-2);
  }
  .chip-text {
    min-width: 0;
    padding-right: 6px;
    overflow-wrap: anywhere;
  }
  .link,
  .text-link {
    padding: 0 6px 0 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .text-link {
    padding: 0 7px;
    color: var(--accent);
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .link:hover,
  .link:focus-visible,
  .text-link:hover {
    text-decoration: underline;
    outline: none;
  }
  .chip-x {
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--text-faint);
    cursor: pointer;
  }
  .chip-x:hover,
  .chip-x:focus-visible {
    background: var(--bg-hover);
    color: var(--text);
    outline: none;
  }
  .chip-input {
    flex: 1;
    width: auto;
    min-width: 6em;
    height: 24px;
  }
  .yaml {
    box-sizing: border-box;
    width: 100%;
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--code-bg);
    color: var(--text);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .yaml.inline {
    padding: 4px 7px;
    color: var(--text-muted);
  }
  .remove {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    margin-top: 1px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text-faint);
    cursor: pointer;
    opacity: 0;
  }
  .row:hover .remove,
  .row:focus-within .remove,
  .remove:focus-visible {
    opacity: 1;
  }
  .remove:hover,
  .remove:focus-visible {
    background: var(--bg-hover);
    color: var(--err);
    outline: none;
  }
  @media (hover: none) {
    .remove {
      opacity: 1;
    }
  }
  .add {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 28px;
    margin-top: 2px;
    padding: 0 8px 0 4px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text-faint);
    font: inherit;
    cursor: pointer;
  }
  .add:hover,
  .add:focus-visible {
    background: var(--bg-hover);
    color: var(--text);
    outline: none;
  }
  .error {
    padding: 0 7px;
    color: var(--err);
  }
  @media (max-width: 560px) {
    .row {
      grid-template-columns: minmax(6em, 8.5em) minmax(0, 1fr) 26px;
      gap: var(--space-1);
    }
  }
</style>
