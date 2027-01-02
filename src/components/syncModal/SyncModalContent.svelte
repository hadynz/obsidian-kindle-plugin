<script lang="ts">
  import type { App } from 'obsidian';
  import type { Book, SyncMode } from '~/models';
  import IdleView from './views/IdleView.svelte';
  import SyncingView from './views/SyncingView.svelte';
  import { store } from './store';

  import RunResults from './views/RunResults.svelte';
  import SyncLog from './views/SyncLog.svelte';
  import MatchReview from './views/MatchReview.svelte';
  import type SyncManager from '~/sync/syncManager';
  import type { PendingMatch } from '~/sync/syncManager/matches';
  import { ignoredTitle } from '~/ignoredBooks';
  import { settingsStore } from '~/store';
  export let manager: SyncManager;
  export let app: App;
  export let openNote: (path: string) => void;
  $: finished = $store.status === 'sync:complete' || $store.status === 'sync:cancelled';
  let showLast = false;
  const lastTitle = 'Last sync results';
  let reviewing: PendingMatch[] = [];
  $: ignored = ignoredTitle($settingsStore.ignoredBooks);
  $: matches = $store.matches.filter(
    (match) =>
      match.folder === $settingsStore.highlightsFolder &&
      !ignored(match.book.title)
  );
  function review(book?: Book) {
    reviewing = book ? matches.filter((m) => m.book === book) : matches;
    store.title('Review matches');
  }
  function back() {
    reviewing = [];
    store.title(showLast ? lastTitle : undefined);
  }
  function done() {
    reviewing = [];
    showLast = false;
    onDone();
  }
  export let onDone: () => void;
  export let onBackground: () => void;
  export let onRetry: () => void;
  export let onClick: (mode: SyncMode) => void;
</script>

{#if reviewing.length && $store.reviewTitle}
  <MatchReview {app} {manager} matches={reviewing} {back} {done} />
{:else if $store.run && (finished || (showLast && $store.status === 'idle'))}
  {#key $store.run.started}
    <RunResults
      run={$store.run}
      {matches}
      {review}
      {openNote}
      onDone={done}
      {onBackground}
      backTitle={showLast ? lastTitle : undefined}
      onRetry={finished ? onRetry : undefined}
    >
      {#if $store.activityLog.length}<SyncLog />{/if}
    </RunResults>
  {/key}
{:else if $store.status === 'idle'}
  {#if matches.length}<button class="pending-review" on:click={() => review()}
      >Review matches ({matches.length})</button
    >{/if}
  <IdleView
    {app}
    onSync={onClick}
    showResults={$store.run && ($store.run.results.size || $store.run.error)
      ? () => {
          showLast = true;
          store.title(lastTitle);
        }
      : undefined}
  />
{:else if finished}
  <button on:click={done}>Done</button>
{:else}
  <SyncingView />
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
