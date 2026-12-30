<script lang="ts">
  import type { App } from 'obsidian';
  import type { SyncMode } from '~/models';
  import IdleView from './views/IdleView.svelte';
  import SyncingView from './views/SyncingView.svelte';
  import { store } from './store';

  export let app: App;
  export let onDone: () => void;
  export let onRetry: () => void;
  export let onClick: (mode: SyncMode) => void;
</script>

{#if $store.status === 'idle'}
  <IdleView {app} onSync={onClick} />
{:else}
  <SyncingView {onDone} {onRetry} />
{/if}

<style>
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
