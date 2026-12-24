<script lang="ts">
  // Short guides to what matters most: a list of topics and the steps of the
  // open one. The text lives in strings.ts; parts between backticks show as
  // keys or Markdown, never as HTML.
  import Icon from './Icon.svelte'
  import { router } from '../lib/router.svelte'
  import { strings } from '../lib/strings'

  const t = strings.tutorials
  const topic = $derived(t.topics.find((x) => x.id === router.topic) ?? t.topics[0]!)
  const index = $derived(t.topics.indexOf(topic))
  const next = $derived(t.topics[index + 1] ?? null)

  /** A step split into text and `code` parts. */
  const parts = (text: string) => text.split('`').map((p, i) => ({ code: i % 2 === 1, text: p }))
</script>

{#snippet rich(text: string)}{#each parts(text) as p, i (i)}{#if p.code}<kbd>{p.text}</kbd>{:else}{p.text}{/if}{/each}{/snippet}

<section class="page tutorials" aria-labelledby="topic-title">
  <header class="page-head"><h1 id="topic-title" data-wire-title>{topic.title}</h1></header>
    <article>
      <p class="summary">{topic.summary}</p>
      <ol class="steps" class:none={topic.steps.length === 0}>
        {#each topic.steps as step, i (i)}
          <li>
            <span class="step-num" aria-label={t.stepOf(i + 1, topic.steps.length)}>{i + 1}</span>
            <p>{@render rich(step)}</p>
          </li>
        {/each}
      </ol>
      {#if 'rows' in topic && topic.rows}
        <table class="sheet">
          <tbody>
            {#each topic.rows as [syntax, meaning] (syntax)}
              <tr>
                <td><code>{syntax}</code></td>
                <td>{meaning}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
      {#if 'tip' in topic && topic.tip}
        <aside class="tip"><strong>{t.tip}:</strong> {@render rich(topic.tip)}</aside>
      {/if}
      {#if next}
        <button type="button" class="next" onclick={() => router.goTutorials(next.id)}>
          {next.title}
          <Icon name="chevron" size={16} />
        </button>
      {/if}
    </article>
</section>

<style>
  .summary {
    margin-top: 6px;
    color: var(--text-muted);
  }
  .step-num {
    display: grid;
    flex: none;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: var(--bg-sunken);
    color: var(--text-muted);
    font-size: var(--text-xs);
    font-weight: 650;
  }
  .steps {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    margin: var(--space-4) 0;
    padding: 0;
    list-style: none;
  }
  .steps.none {
    display: none;
  }
  .sheet:first-of-type {
    margin-top: var(--space-4);
  }
  .steps li {
    display: flex;
    align-items: flex-start;
    gap: 12px;
  }
  .steps p {
    margin: 2px 0 0;
    line-height: 1.6;
  }
  kbd {
    padding: 1px 6px;
    border: 1px solid var(--line-strong);
    border-radius: 5px;
    background: var(--bg-raised);
    font-family: var(--font-mono);
    font-size: 0.88em;
    white-space: nowrap;
  }
  .sheet {
    width: 100%;
    margin-bottom: var(--space-4);
    border-collapse: collapse;
    font-size: var(--text-sm);
  }
  .sheet td {
    padding: 8px 10px;
    border-bottom: 1px solid var(--line);
    vertical-align: top;
  }
  .sheet td:first-child {
    width: 38%;
    white-space: nowrap;
  }
  .sheet code {
    padding: 2px 6px;
    border-radius: 5px;
    background: var(--bg-sunken);
    font-family: var(--font-mono);
    font-size: 0.92em;
  }
  .tip {
    padding: 12px 14px;
    border-left: 3px solid var(--accent);
    border-radius: var(--radius-sm);
    background: var(--accent-soft);
    font-size: var(--text-sm);
  }
  .next {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-top: var(--space-4);
    padding: 8px 12px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text);
    font-weight: 550;
    cursor: pointer;
  }
  .next:hover {
    background: var(--bg-hover);
  }
</style>
