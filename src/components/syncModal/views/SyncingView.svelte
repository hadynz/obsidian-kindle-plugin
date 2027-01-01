<script lang="ts">
  import { setIcon } from 'obsidian';
  import { currentAmazonRegion } from '~/amazonRegion';
  import { syncCancellation } from '~/sync/syncCancellation';
  import { store } from '../store';
  import SyncLog from './SyncLog.svelte';
  $: cancelling = $store.status === 'sync:cancelling';
  $: amazon = $store.syncMode === 'amazon';
  $: html = $store.syncMode === 'kindle-html';
  $: added = $store.highlightsAdded ?? 0;
  $: checked =
    ($store.syncedCount ?? 0) + $store.erroredJobs.length + ($store.reviewCount ?? 0);
  $: total = $store.totalBooks;
  let activity: string;
  $: if (cancelling) activity = 'Finishing the current step…';
  else if ($store.status === 'sync:login')
    activity = `Connecting to ${currentAmazonRegion().hostname}…`;
  else if ($store.currentJob) activity = $store.currentJob.book.title;
  else if ($store.status === 'sync:fetching-books') activity = 'Checking your Kindle library…';
  else
    activity = amazon
      ? 'Opening your Kindle notebook…'
      : html
      ? 'Reading HTML files…'
      : 'Reading your clippings…';
</script>

<div class="result">
  <div class="summary" aria-live="polite">
    <span class="status" class:pending={!cancelling} aria-hidden="true">
      {#key cancelling}<span use:setIcon={cancelling ? 'x' : 'refresh-cw'} />{/key}
    </span>
    <h2>
      {cancelling
        ? 'Cancelling sync'
        : amazon
        ? 'Syncing highlights'
        : html
        ? 'Importing highlights'
        : 'Importing clippings'}
    </h2>
    <p>
      {amazon ? 'Amazon Kindle Notebook' : html ? 'Kindle HTML export' : 'My Clippings.txt'}
    </p>
  </div>
  <div class="progress">
    {#if total}
      <progress max={total} value={checked} aria-label="Books checked" />
    {:else}
      <progress aria-label="Sync in progress" />
    {/if}
    <div class="progress-label">
      <span>{activity}</span>
      {#if total}<span>{checked.toLocaleString()} of {total.toLocaleString()}</span>{/if}
    </div>
  </div>

  {#if $store.erroredJobs.length}<p>{$store.erroredJobs.length} failed · {added} added</p>{/if}
  <SyncLog />
  <button class="mod-warning" disabled={cancelling} on:click={() => syncCancellation.cancel()}>
    {cancelling ? 'Cancelling…' : 'Cancel sync'}
  </button>
</div>

<style>
  .result {
    display: grid;
    gap: 16px;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .summary {
    text-align: center;
    padding: 10px 0 4px;
  }
  .status {
    width: 46px;
    height: 46px;
    margin: 0 auto 12px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--background-secondary);
    color: var(--text-muted);
  }

  .status > span {
    display: flex;
  }
  .status {
    --icon-size: 22px;
  }
  .pending {
    color: var(--text-accent);
    background: rgba(var(--interactive-accent-rgb), 0.12);
  }
  .pending > span {
    animation: turn 2.4s linear infinite;
  }
  @keyframes turn {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .pending > span {
      animation: none;
    }
  }
  .summary h2 {
    color: var(--text-normal);
    font-size: var(--font-ui-large);
    line-height: 1.3;
    margin: 0;
  }

  .summary p,
  .progress-label {
    color: var(--text-muted);
    font-size: var(--font-ui-small);
  }
  .summary p {
    margin: 5px 0 0;
  }
  .progress progress {
    display: block;
    width: 100%;
    height: 6px;
  }
  .progress-label {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin-top: 8px;
  }
  .progress-label span + span {
    flex: none;
    font-variant-numeric: tabular-nums;
  }
</style>
