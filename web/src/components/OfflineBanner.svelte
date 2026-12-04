<script lang="ts">
  import Icon from './Icon.svelte'
  import { connectivity } from '../lib/state/connectivity.svelte'
  import { strings } from '../lib/strings'
</script>

<!-- Above the whole app while the server can't be reached. -->
{#if connectivity.offline}
  <div class="offline" role="status">
    <Icon name="offline" size={17} />
    <p><strong>{strings.offline.title}</strong> {strings.offline.text}</p>
  </div>
{/if}

<style>
  .offline {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-4);
    border-bottom: 1px solid var(--line);
    background: var(--warn-soft);
    color: var(--warn-text);
    font-size: var(--text-sm);
  }
  p {
    flex: 1;
    margin: 0;
  }
  strong {
    font-weight: 650;
  }
</style>
