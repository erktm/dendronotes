<script lang="ts">
  // The headings of the open note and the sentences other notes mention it in.
  // The notes themselves stand in "leads here" and "leads to" already.
  import type { NoteSession } from '../lib/state/note.svelte'
  import { app } from '../lib/state/app.svelte'
  import { layout } from '../lib/state/layout.svelte'
  import { live } from '../lib/state/live.svelte'
  import { backlinks as fetchBacklinks, mentions as fetchMentions, type Backlink, type Mention, type MentionNote } from '../lib/api/soma'
  import { contextParts } from '../lib/context'
  import type { SnippetPart } from '../lib/snippet'
  import { displayName } from '../lib/paths'
  import { outline } from '../lib/outline'
  import { strings } from '../lib/strings'

  let { session }: { session: NoteSession } = $props()

  const t = strings.details

  const headings = $derived(outline(session.content))
  /** The list starts at the left, whatever level its first heading has. */
  const top = $derived(Math.min(...headings.map((h) => h.level)))

  /** Notes with synapses to this one; null while loading. */
  let linked = $state.raw<Backlink[] | null>(null)
  /** Notes naming this one as plain text without a synapse to it. */
  let unlinked = $state.raw<MentionNote[]>([])
  let complete = $state(true)
  let loadedFor = ''
  /** Bumped to load again at once (after linking a mention). */
  let reload = $state(0)
  let linking = $state(false)

  $effect(() => {
    const path = session.path
    void live.version // a change anywhere may add or remove mentions
    void reload
    if (path !== loadedFor) {
      linked = null
      unlinked = []
    }
    const ctrl = new AbortController()
    const timer = setTimeout(
      () => {
        loadedFor = path
        fetchBacklinks(path, ctrl.signal).then(
          (found) => (linked = found),
          () => {
            if (!ctrl.signal.aborted) linked ??= []
          },
        )
        fetchMentions(path, ctrl.signal).then(
          (found) => {
            unlinked = found.mentions
            complete = found.complete
          },
          () => undefined,
        )
      },
      path === loadedFor ? 300 : 0,
    )
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  })

  /** The line as it reads, with the name of this note marked. */
  const sentence = (from: string, context: string) => contextParts(context, (ref) => app.resolveSynapse(ref.target, ref.markdown, from) === session.path)

  async function link(note: string, m: Mention) {
    if (linking) return
    linking = true
    try {
      if (await app.linkMention(session.path, note, m)) reload++
    } finally {
      linking = false
    }
  }
</script>

{#snippet line(path: string, at: number, parts: SnippetPart[])}
  <button type="button" class="line" title={t.openAt(displayName(path), at)} onclick={() => void app.openAt(path, at)}>
    {#each parts as p, i (i)}{#if p.mark}<strong>{p.text}</strong>{:else}{p.text}{/if}{/each}
  </button>
{/snippet}

<aside class="panel" aria-label={t.label}>
  <h3 class="io">{t.headings}</h3>
  {#if headings.length}
    <ol>
      {#each headings as h (h.line)}
        <li class="level-{Math.min(h.level - top, 3)}">
          <button type="button" class="r" onclick={() => (layout.opened(), (app.scrollRequest = { line: h.line, slug: h.slug }))}><span class="r-name">{h.text}</span></button>
        </li>
      {/each}
    </ol>
  {:else}
    <p class="nothing">{t.noHeadings}</p>
  {/if}

  <h3 class="io">{t.mentions}</h3>
  {#if linked?.length === 0 && unlinked.length === 0}
    <p class="nothing">{t.noMentions}</p>
  {/if}
  <ul>
    {#each linked ?? [] as b (b.path)}
      <li>
        <button type="button" class="r" onclick={() => void app.navigate(b.path)}><span class="r-name">{displayName(b.path)}</span></button>
        <div class="lines">
          {#each b.synapses as s, i (i)}{@render line(b.path, s.line, sentence(b.path, s.context))}{/each}
        </div>
      </li>
    {/each}
  </ul>

  {#if unlinked.length}
    <h3 class="io">{t.unlinked}</h3>
    <ul>
      {#each unlinked as n (n.path)}
        <li>
          <button type="button" class="r" onclick={() => void app.navigate(n.path)}><span class="r-name">{displayName(n.path)}</span></button>
          <div class="lines">
            {#each n.mentions as m (`${m.line}:${m.occurrence}`)}
              <div class="open">
                {@render line(n.path, m.line, contextParts(m.context))}
                {#if app.can.write && !n.readOnly}
                  {@const what = t.linkMentionTitle(m.text, displayName(n.path))}
                  <button type="button" class="link" title={what} aria-label={what} disabled={linking} onclick={() => void link(n.path, m)}>{t.linkMention}</button>
                {/if}
              </div>
            {/each}
          </div>
        </li>
      {/each}
    </ul>
    {#if !complete}<p class="nothing">{t.mentionsIncomplete}</p>{/if}
  {/if}
</aside>

<style>
  .panel {
    overflow: auto;
    padding-bottom: 24px;
  }
  .io:not(:first-child) {
    margin-top: 14px;
  }
  .nothing {
    margin: 0;
    padding: 4px 24px;
    color: var(--text-muted);
    font-size: var(--row-text);
    line-height: 22px;
  }
  ol,
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .level-1 .r {
    padding-left: 26px;
  }
  .level-2 .r {
    padding-left: 42px;
  }
  .level-3 .r {
    padding-left: 58px;
  }
  .lines {
    margin: 0 14px 8px 24px;
    border-left: 1.3px solid var(--line-strong);
  }
  .line {
    display: -webkit-box;
    overflow: hidden;
    width: 100%;
    padding: 4px 10px 4px 14px;
    border: 0;
    border-radius: 0 var(--corner) var(--corner) 0;
    background: transparent;
    color: var(--text-muted);
    font-size: 13.5px;
    line-height: 20px;
    text-align: left;
    cursor: pointer;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
  }
  .line:hover {
    background: var(--bg-hover);
    color: var(--text);
  }
  .line strong {
    color: var(--text);
    font-weight: 600;
  }
  .open {
    display: flex;
    align-items: flex-start;
    gap: 6px;
  }
  .open .line {
    flex: 1;
    min-width: 0;
  }
  .link {
    flex: none;
    height: 28px;
    padding: 0 12px;
    border: 1px solid var(--line-strong);
    border-radius: var(--pill);
    background: transparent;
    color: var(--accent);
    font-size: 12.5px;
    cursor: pointer;
  }
  .link:hover {
    background: var(--bg-hover);
  }
  .link:disabled {
    cursor: default;
    opacity: 0.6;
  }
</style>
