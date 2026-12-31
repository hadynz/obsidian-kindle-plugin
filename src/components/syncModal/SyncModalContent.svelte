<script lang="ts">
  import type { App } from 'obsidian';
  import type { SyncMode } from '~/models';
  import IdleView from './views/IdleView.svelte';
  import SyncingView from './views/SyncingView.svelte';
  import { store } from './store';

  import MatchReview from './views/MatchReview.svelte';
  import type SyncManager from '~/sync/syncManager';
  import type { PendingMatch } from '~/sync/syncManager/matches';
  import { settingsStore } from '~/store';
  export let manager: SyncManager;
  export let app: App;
  let reviewing: PendingMatch[] = [];
  $: matches = $store.matches.filter(
    (match) =>
      match.folder === $settingsStore.highlightsFolder &&
      !$settingsStore.ignoredBooks?.some(
        (phrase) =>
          phrase.trim() && match.book.title.toLowerCase().includes(phrase.trim().toLowerCase())
      )
  );
  function review() {
    reviewing = matches;
    store.title('Review matches');
  }
  function back() {
    reviewing = [];
    store.title();
  }
  export let onDone: () => void;
  export let onRetry: () => void;
  export let onClick: (mode: SyncMode) => void;
</script>

{#if reviewing.length && $store.reviewTitle}
  <MatchReview
    {app}
    {manager}
    matches={reviewing}
    {back}
    done={() => {
      reviewing = [];
      onDone();
    }}
  />
{:else if $store.status === 'idle'}
  {#if matches.length}<button class="pending-review" on:click={review}
      >Review matches ({matches.length})</button
    >{/if}
  <IdleView {app} onSync={onClick} />
{:else}
  <SyncingView {onDone} {onRetry} {review} pending={matches.length} />
{/if}

<style>
  .pending-review {
    width: 100%;
    margin-bottom: 12px;
    color: var(--text-accent);
  }
  :global(.modal.kp-shelf-modal) {
    width: min(532px, 94vw);
    padding: 22px clamp(16px, 4vw, 28px);
  }
  :global(.kp-shelf-modal .modal-title) {
    display: flex;
    align-items: center;
    gap: 9px;
    font-size: var(--font-ui-medium);
    font-weight: var(--font-semibold);
  }
  :global(.kp-shelf-modal .modal-title svg) {
    color: var(--interactive-accent);
    display: block;
    width: 20px;
    height: 20px;
  }
</style>
