<script lang="ts">
  import { setIcon } from 'obsidian';
  import type { BookOutcome, SyncRun } from '~/sync/outcomes';
  import { categories, count, explain, method } from './results';
  import { isKindleCover } from './cover';
  export let run: SyncRun;
  export let row: BookOutcome;
  export let openNote: (path: string) => void;
  $: book = row.book;
  $: compared = row.found !== undefined && row.added !== undefined;
</script>

<div class="identity">
  <div class="cover" aria-hidden="true">
    <span use:setIcon={'book-open'} />
    {#if book.imageUrl && isKindleCover(book.imageUrl)}
      <img
        src={book.imageUrl}
        alt=""
        {...{ referrerpolicy: 'no-referrer' }}
        on:error={(e) => (e.currentTarget.hidden = true)}
      />
    {/if}
  </div>
  <div>
    <h2>{book.title}</h2>
    {#if book.author}<p>{book.author}</p>{/if}
  </div>
</div>
<div
  class="outcome"
  class:warning={row.status === 'failed' || row.status === 'review' || !!row.unavailable}
>
  <strong
    ><span use:setIcon={categories[row.status].icon} />{categories[row.status].label}</strong
  >
  <p>{explain(row, run)}</p>
  {#if row.unavailable}<p>
      Amazon could not display {count(row.unavailable, 'highlight')}. Check the original in
      Kindle for missing images or tables.
    </p>{/if}
</div>
{#if row.found !== undefined}
  <div class="metrics">
    <div><strong>{row.found.toLocaleString()}</strong>Found</div>
    {#if compared}
      <div><strong>{(row.found - row.added).toLocaleString()}</strong>Already tracked</div>
      <div><strong>{row.added.toLocaleString()}</strong>Added</div>
    {/if}
  </div>
{/if}
<dl>
  <dt>Source</dt>
  <dd>
    {run.mode === 'amazon'
      ? (book.amazonSource === 'library' ? 'Kindle library · ' : 'Kindle Notebook · ') +
        run.region
      : run.mode === 'kindle-html'
      ? 'Kindle HTML export'
      : 'My Clippings.txt'}
  </dd>
  {#if row.notebookPage}<dt>First seen</dt>
    <dd>Notebook page {row.notebookPage.toLocaleString()}</dd>{/if}
  {#if row.firstLine}<dt>First entry</dt>
    <dd>Line {row.firstLine.toLocaleString()}</dd>{/if}
  {#if book.asin}<dt>ASIN</dt>
    <dd>{book.asin}</dd>{/if}
  {#if row.destination}
    <dt>Note selection</dt>
    <dd>{method[row.destination.via]}</dd>
    <dt>Note path</dt>
    <dd>{row.destination.path}</dd>
  {:else}
    <dt>Sync folder</dt>
    <dd>{run.folder === '/' ? 'Vault root' : run.folder}</dd>
  {/if}
</dl>
{#if row.destination}
  <button class="open-note" on:click={() => openNote(row.destination.path)}
    >Open note <span use:setIcon={'arrow-up-right'} /></button
  >
{/if}

<style>
  .identity,
  .outcome strong,
  .open-note {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .identity {
    gap: 14px;
  }
  .identity > div {
    min-width: 0;
  }
  .cover {
    width: 44px;
    height: 60px;
    flex: none;
    position: relative;
    display: grid;
    place-items: center;
    background: var(--background-secondary);
    border-left: 3px solid var(--background-modifier-border);
    border-radius: 4px;
    overflow: hidden;
    color: var(--text-muted);
  }
  .cover img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  h2,
  p,
  dl {
    margin: 0;
  }
  h2 {
    font-size: var(--font-ui-large);
    line-height: 1.3;
  }
  p {
    margin-top: 5px;
    line-height: 1.45;
  }
  .identity p,
  dt,
  .metrics {
    color: var(--text-muted);
  }
  span {
    display: flex;
    --icon-size: 16px;
  }
  .outcome {
    background: var(--background-secondary);
    border-radius: var(--radius-m);
    padding: 12px 14px;
  }
  .outcome strong {
    color: var(--text-accent);
    gap: 6px;
  }
  .warning strong {
    color: var(--text-warning);
  }
  .metrics {
    display: flex;
    justify-content: space-around;
    align-items: flex-start;
    text-align: center;
    font-size: var(--font-ui-small);
    padding: 6px 0;
  }
  .metrics > div {
    flex: 1;
    line-height: 1.35;
  }
  .metrics > div + div {
    border-inline-start: 1px solid var(--background-modifier-border);
  }
  .metrics strong {
    display: block;
    font-size: var(--font-ui-large);
    color: var(--text-normal);
    font-variant-numeric: tabular-nums;
    margin-bottom: 3px;
  }
  dl {
    display: grid;
    grid-template-columns: minmax(82px, 29%) minmax(0, 1fr);
    gap: 10px 12px;
    line-height: 1.4;
    font-size: var(--font-ui-small);
  }
  dd {
    margin: 0;
    user-select: text;
  }
  .open-note {
    width: 100%;
    min-height: 34px;
    justify-content: center;
  }
</style>
