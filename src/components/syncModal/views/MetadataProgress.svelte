<script lang="ts">
  import { setIcon } from 'obsidian';
  import { metadata } from '~/metadata';
  import BookCover from './BookCover.svelte';

  let expanded = false;
  $: waiting = $metadata.total - $metadata.completed;
  $: failed = $metadata.failed.length;
  $: unmatched = $metadata.unmatched.length;
  $: matched = $metadata.completed - failed - unmatched;
</script>

{#if $metadata.total}
  <section class="metadata-progress">
    <div class="line">
      <strong role="status"
        >{!waiting
          ? failed
            ? 'Metadata sync finished with errors'
            : 'Metadata sync complete'
          : $metadata.paused
          ? 'Metadata sync paused'
          : 'Adding book metadata'}</strong
      >
      <span>{$metadata.completed.toLocaleString()} of {$metadata.total.toLocaleString()}</span>
    </div>
    <progress
      value={$metadata.completed}
      max={$metadata.total}
      aria-label="Books checked for metadata"
    />
    {#if waiting}
      <div class="line">
        <BookCover imageUrl={$metadata.imageUrl} small />
        <div class="book">
          {#if $metadata.title}<strong title={$metadata.title}>{$metadata.title}</strong>{/if}
          {$metadata.provider}
        </div>
        {#if $metadata.paused}
          <button on:click={() => metadata.resume()}
            ><span use:setIcon={'play'} /> Resume</button
          >
        {:else}
          <button on:click={() => metadata.pause()}
            ><span use:setIcon={'pause'} /> Pause</button
          >
        {/if}
      </div>
    {:else if !expanded}
      <div>{matched} matched · {unmatched} with no match · {failed} failed</div>
    {/if}
    <div class="line links">
      <button
        class="activity"
        aria-expanded={expanded}
        on:click={() => (expanded = !expanded)}
      >
        {#key expanded}<span use:setIcon={expanded ? 'chevron-down' : 'chevron-right'} />{/key}
        {expanded ? 'Hide activity' : 'View activity'}
      </button>
      <button on:click={() => metadata.settings()}
        ><span use:setIcon={'settings'} /> Metadata settings</button
      >
    </div>
    {#if expanded}
      <div class="counts">
        <div><strong>{matched}</strong>Matched</div>
        <div><strong>{unmatched}</strong>No match</div>
        <div><strong>{failed}</strong>Failed</div>
        <div><strong>{waiting}</strong>Waiting</div>
      </div>
      {#if failed || unmatched}
        <!-- Keyboard users can focus and scroll the list of lookups. -->
        <!-- svelte-ignore a11y-no-noninteractive-tabindex -->
        <div
          class="issues"
          tabindex="0"
          role="region"
          aria-label="Unresolved metadata lookups"
        >
          {#if failed}
            <strong>Lookup failed</strong>
            {#each $metadata.failed as title}<div>{title}</div>{/each}
          {/if}
          {#if unmatched}
            <strong>No confident match</strong>
            {#each $metadata.unmatched as title}<div>{title}</div>{/each}
          {/if}
        </div>
      {/if}
    {/if}
    {#if failed && (expanded || !waiting)}
      <button class="retry" on:click={() => metadata.retry()}
        >Retry failed {failed === 1 ? 'lookup' : 'lookups'}</button
      >
    {/if}
    {#if waiting && !$metadata.paused}
      <div>Metadata keeps syncing while Obsidian is open.</div>
    {/if}
  </section>
{/if}

<style>
  .metadata-progress {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 9px;
    border-top: 1px solid var(--background-modifier-border);
    padding-top: 14px;
    margin: 4px 0 8px;
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
    font-size: var(--font-ui-small);
    overflow-wrap: anywhere;
    --icon-size: 15px;
  }
  .line {
    display: flex;
    align-items: center;
    gap: 10px;
    justify-content: space-between;
  }
  .line > span {
    flex: none;
  }
  strong {
    color: var(--text-normal);
    display: block;
    font-size: var(--font-ui-medium);
  }
  progress {
    display: block;
    width: 100%;
    height: 6px;
    accent-color: var(--interactive-accent);
  }
  .book {
    min-width: 0;
    flex: 1;
  }
  .book strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    margin-bottom: 3px;
  }
  button,
  button span {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .links {
    flex-wrap: wrap;
    row-gap: 2px;
  }
  .links button {
    padding: 3px 0;
    height: auto;
    background: transparent;
    box-shadow: none;
    font-size: inherit;
    color: var(--text-accent);
    cursor: pointer;
  }
  .links button.activity {
    color: var(--text-muted);
  }
  .links button:hover {
    text-decoration: underline;
  }
  .counts {
    display: flex;
    justify-content: space-around;
    background: var(--background-secondary);
    padding: 10px 0;
    border-radius: var(--radius-m);
    text-align: center;
  }
  .issues {
    max-height: 9em;
    overflow: auto;
    line-height: 1.5;
  }
  .issues strong {
    font-size: inherit;
  }
  .issues div + strong {
    margin-top: 6px;
  }
  .retry {
    justify-self: start;
  }
</style>
