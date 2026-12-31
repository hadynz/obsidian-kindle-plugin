<script lang="ts">
  import { store } from '../store';
  import { count } from './results';
  let copyStatus = '';
  let detailsOpen = false;
  $: finished = $store.status === 'sync:complete' || $store.status === 'sync:cancelled';
  $: added = $store.highlightsAdded ?? 0;
  $: total = $store.run?.results.size ?? $store.totalBooks ?? 0;
  const elapsed = (ms: number) => {
    if (ms < 1000) return `${ms}ms`;
    if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
    return `${Math.floor(ms / 60000)}m ${Math.floor(ms / 1000) % 60}s`;
  };

  const copyLog = async () => {
    try {
      const lines = $store.activityLog.map(({ message, deltaMs, indent }) => {
        const delta = deltaMs != null ? `+${elapsed(deltaMs)}\t` : '';
        return delta + '  '.repeat(indent) + message;
      });
      await navigator.clipboard.writeText(lines.join('\n'));
      copyStatus = 'Copied';
    } catch {
      copyStatus = 'Could not copy log';
    }
  };
</script>

{#if $store.activityLog.length}
  <details bind:open={detailsOpen}>
    <summary>Sync details</summary>
    {#if detailsOpen}
      {#if finished}
        <p class="log-summary">
          {count(total, 'book')} in this run · {count(
            $store.highlightsSynced ?? 0,
            'highlight'
          )}
          checked · {added.toLocaleString()} added{#if $store.syncDurationMs != null}
            · {elapsed($store.syncDurationMs)}{/if}
        </p>
      {/if}
      <!-- Keyboard users can focus and scroll the activity log. -->
      <!-- svelte-ignore a11y-no-noninteractive-tabindex -->
      <div class="log" tabindex="0" role="region" aria-label="Sync log">
        {#each $store.activityLog as entry}
          <div class:indent={entry.indent > 0}>
            <span>{entry.message}</span>
            <small>{entry.deltaMs != null ? `+${elapsed(entry.deltaMs)}` : ''}</small>
          </div>
        {/each}
      </div>
      <div class="copy">
        <button on:click={copyLog}>Copy log</button><span role="status">{copyStatus}</span>
      </div>
    {/if}
  </details>
{/if}

<style>
  summary,
  .log-summary,
  .copy,
  .log small {
    color: var(--text-muted);
    font-size: var(--font-ui-small);
  }
  .log > div,
  .copy {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .log small {
    flex: none;
    font-variant-numeric: tabular-nums;
  }
  summary {
    cursor: pointer;
  }
  .log-summary {
    margin: 10px 0 0;
  }
  .log {
    max-height: 10em;
    overflow: auto;
    margin-top: 8px;
    padding: 8px 10px;
    border-radius: var(--radius-s);
    background: var(--background-secondary);
    font-size: var(--font-ui-small);
  }
  .log > div {
    padding: 2px 0;
  }
  .log .indent {
    padding-inline-start: 10px;
  }

  .copy {
    margin-top: 8px;
    justify-content: flex-start;
  }
</style>
