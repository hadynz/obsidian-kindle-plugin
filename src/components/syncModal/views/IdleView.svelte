<script lang="ts">
  import { App, normalizePath, setIcon } from 'obsidian';
  import { openFolderPicker } from '~/components/folderPicker';
  import { isVaultFolder } from '~/components/folderPicker/folders';
  import type { SyncMode } from '~/models';
  import { metadata } from '~/metadata';
  import MetadataProgress from './MetadataProgress.svelte';
  import { fileStore, settingsStore } from '~/store';
  import { store } from '../store';
  import SyncStats from './SyncStats.svelte';

  export let app: App;
  export let showResults: (() => void) | undefined;
  export let onSync: (mode: SyncMode) => void;

  let selectedMode = $settingsStore.lastSyncMode;
  $: folder = normalizePath($settingsStore.highlightsFolder) || '/';
  $: missing = !isVaultFolder(app.vault, folder);
  $: ignored = $settingsStore.ignoredBooks?.length ?? 0;
  $: amazon = selectedMode === 'amazon';

  let showActivity = false;
  $: if ($metadata.completed < $metadata.total) showActivity = true;

  function start() {
    missing = !isVaultFolder(app.vault, folder);
    if (!missing) onSync(selectedMode);
  }
</script>

<SyncStats {showResults} compact={showActivity} />
{#if showActivity}
  <MetadataProgress />
{:else if $metadata.failed.length || $metadata.unmatched.length}
  <p class="disclosure">
    <button on:click={() => (showActivity = true)}>View metadata activity</button>
  </p>
{/if}
<div class="choices">
  <label class="row">
    <span use:setIcon={'cloud'} /> Source
    <select bind:value={selectedMode}>
      <option value="amazon">Amazon Kindle</option>
      <option value="my-clippings">My Clippings.txt</option>
      <option value="kindle-html">Kindle HTML export</option>
    </select>
    <span use:setIcon={'chevron-down'} />
  </label>
  <button
    class="row destination"
    on:click={() => openFolderPicker(app, () => (missing = false))}
  >
    <span use:setIcon={'folder'} /> Save to
    <strong title={folder} dir="rtl"
      ><bdi>{folder === '/' ? 'Vault root' : folder.split('/').join(' / ')}</bdi></strong
    >
    <span use:setIcon={'chevron-down'} />
  </button>
</div>
{#if missing}
  <p role="alert">This folder is missing. Choose or create a folder in Save to.</p>
{:else if $store.syncError}
  <p role="alert">{$store.syncError}</p>
{/if}
{#if ignored}
  <p>{ignored} {ignored === 1 ? 'book is' : 'books are'} excluded in settings.</p>
{/if}
{#if $metadata.apple && !$settingsStore.hasStartedSync}
  <p class="disclosure">
    To find metadata, the plugin sends only book titles and authors to Apple Books.
    <button on:click={() => metadata.settings()}>Metadata settings</button>
  </p>
{/if}
<button class="mod-cta sync" disabled={missing} on:click={start}>
  {#if amazon}
    <span use:setIcon={'refresh-cw'} />
    {$fileStore.fileCount ? 'Sync highlights' : 'Import highlights'}
  {:else if selectedMode === 'kindle-html'}
    <span use:setIcon={'files'} />
    Choose HTML files
  {:else}
    <span use:setIcon={'file-text'} />
    {$settingsStore.rememberClippings && $settingsStore.clippingsFile
      ? 'Import My Clippings.txt'
      : 'Choose My Clippings.txt'}
  {/if}
</button>
{#if !$settingsStore.rereadDismissed}
  <div class="promo">
    <a
      href="https://hady.geek.nz/reread/?utm_source=obsidian"
      target="_blank"
      rel="noreferrer"
    >
      <span class="logo" aria-hidden="true">re<span>:</span></span>
      <span class="copy"
        ><strong>Re:read for iPhone</strong>Take your Kindle highlights with you.</span
      >
      <span use:setIcon={'chevron-right'} />
    </a>
    <button aria-label="Dismiss Re:read" on:click={settingsStore.actions.dismissReread}>
      <span use:setIcon={'x'} />
    </button>
  </div>
{/if}

<style>
  .choices {
    border: 1px solid var(--background-modifier-border);
    --row-radius: 11px;
    border-radius: calc(var(--row-radius) + 1px);
    overflow: hidden;
  }
  .row,
  .sync,
  .promo,
  .promo a {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .row,
  .promo button,
  .row select {
    box-shadow: none;
    border: none;
    background: none;
    color: var(--text-muted);
    cursor: pointer;
    border-radius: 0;
  }
  .row {
    position: relative;
    justify-content: flex-start;
    width: 100%;
    height: 48px;
    padding: 0 14px;
    font-size: var(--font-ui-medium);
    font-size: min(var(--font-ui-medium), max(14px, 5cqi));
    white-space: nowrap;
  }
  .row:first-child {
    border-radius: var(--row-radius) var(--row-radius) 0 0;
  }
  .row:last-child {
    border-radius: 0 0 var(--row-radius) var(--row-radius);
  }
  .row:hover,
  .promo button:hover {
    background: var(--background-modifier-hover);
  }
  .row:focus-visible,
  .row:has(select:focus-visible) {
    box-shadow: inset 0 0 0 2px var(--interactive-accent);
  }
  .row :global(svg),
  .sync :global(svg),
  .promo :global(svg) {
    display: block;
    width: 16px;
    height: 16px;
  }
  .row span:last-child :global(svg),
  .promo :global(svg) {
    width: 14px;
    height: 14px;
  }
  .row + .row {
    border-top: 1px solid var(--background-modifier-border);
  }
  .row strong,
  .row select {
    color: var(--text-normal);
    font-size: inherit;
    font-weight: var(--font-semibold);
    margin-left: auto;
    min-width: 0;
  }
  .row strong {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .row select {
    appearance: none;
    border-radius: inherit;
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    padding: 0 38px 0 80px;
    text-align: right;
    text-align-last: right;
  }
  .row select + span {
    margin-left: auto;
    pointer-events: none;
  }
  .sync {
    width: 100%;
    height: 44px;
    margin-top: 16px;
    font-size: var(--font-ui-medium);
    font-size: min(var(--font-ui-medium), max(14px, 5cqi));
    font-weight: var(--font-semibold);
    border-radius: 9px;
  }
  p {
    font-size: var(--font-ui-small);
    color: var(--text-muted);
    overflow-wrap: anywhere;
  }
  p[role='alert'] {
    color: var(--text-error);
  }
  .disclosure {
    line-height: 1.45;
    margin-bottom: 0;
  }
  .disclosure button {
    padding: 0;
    height: auto;
    background: transparent;
    box-shadow: none;
    color: var(--text-accent);
    font-size: inherit;
    cursor: pointer;
  }
  .disclosure button:hover {
    text-decoration: underline;
  }
  .promo {
    margin-top: 21px;
    padding-top: 16px;
    border-top: 1px solid var(--background-modifier-border);
  }
  .promo a {
    flex: 1;
    color: var(--text-muted);
    text-decoration: none;
    font-size: var(--font-ui-small);
    gap: 12px;
  }
  .promo button {
    padding: 6px;
    border-radius: 6px;
  }
  .copy {
    flex: 1;
  }
  .copy strong {
    display: block;
    color: var(--text-normal);
    font-size: var(--font-ui-medium);
    font-size: min(var(--font-ui-medium), max(14px, 5cqi));
    margin-bottom: 3px;
  }
  .promo a:hover strong {
    color: var(--text-accent);
  }
  .logo {
    flex: none;
    width: 41px;
    text-align: center;
    border-radius: 10px;
    font: bold 27px/41px Georgia, serif;
    letter-spacing: -0.06em;
    color: white;
    background: #1d1b24;
  }
  .logo span {
    color: #ffd43b;
  }
</style>
