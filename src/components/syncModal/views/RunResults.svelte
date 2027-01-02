<script lang="ts">
  import { setIcon } from 'obsidian';
  import { tick } from 'svelte';
  import { metadata } from '~/metadata';
  import MetadataProgress from './MetadataProgress.svelte';
  import type { BookOutcome, BookStatus, SyncRun } from '~/sync/outcomes';
  import { store } from '../store';
  import type { Book } from '~/models';
  import type { PendingMatch } from '~/sync/syncManager/matches';
  import BookDetails from './BookDetails.svelte';
  import { categories, count, missingHint, search, summarise } from './results';

  export let run: SyncRun;
  export let matches: PendingMatch[];
  export let review: (book?: Book) => void;
  export let backTitle: string | undefined;
  $: pending = matches.length;
  $: previousMatches = matches.filter((m) => !run.results.has(m.book)).length;
  $: selectedMatch = matches.find((m) => m.book === selected?.book);
  export let onDone: () => void;
  export let onBackground: () => void;
  export let onRetry: (() => void) | undefined = undefined;
  export let openNote: (path: string) => void;

  const pageSize = 50;
  let filter: BookStatus | undefined;
  let selected: BookOutcome | undefined;
  let query = '';
  let limit = pageSize;
  let container: HTMLElement;
  let field: HTMLInputElement;
  let list: HTMLElement;
  let scroll = 0;
  let focusRow = 0;
  let backButton: HTMLButtonElement;
  $: summary = summarise(run);
  $: group = summary.groups.find((g) => g.status === filter);
  $: entries = search(group?.rows ?? summary.rows, query);
  $: browsing = !!(group || query.trim());
  $: title = selected ? 'Book sync result' : browsing ? 'Sync results' : backTitle;
  $: store.title(title);
  $: canRetry =
    onRetry && !run.cancelled && !run.error && (summary.failures.length > 0 || !!run.warning);
  $: amazon = run.mode === 'amazon';
  $: html = run.mode === 'kindle-html';
  $: time = new Date(run.started).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  $: source = run.retry
    ? 'Amazon retry'
    : amazon
    ? 'Amazon Kindle'
    : html
    ? 'Kindle HTML'
    : 'My Clippings';

  async function choose(status: BookStatus) {
    filter = status;
    limit = pageSize;
    await tick();
    field?.focus();
  }
  async function inspect(row: BookOutcome, index: number) {
    scroll = list.scrollTop;
    focusRow = index;
    selected = row;
    await tick();
    backButton?.focus();
  }
  async function back() {
    if (selected) {
      selected = undefined;
      await tick();
      if (list) {
        list.scrollTop = scroll;
        list.querySelectorAll('button')[focusRow]?.focus({ preventScroll: true });
      }
      return;
    }
    const previous = filter;
    filter = undefined;
    query = '';
    limit = pageSize;
    await tick();
    const button = container.querySelector<HTMLButtonElement>(`[data-outcome="${previous}"]`);
    (button ?? field)?.focus();
  }
  function resetPage() {
    limit = pageSize;
    if (list) list.scrollTop = 0;
  }
</script>

<div class="run-results" bind:this={container}>
  {#if selected || browsing}
    <button class="flat back" bind:this={backButton} on:click={back}>
      <span use:setIcon={'arrow-left'} />{selected
        ? group?.label ?? 'Search results'
        : 'All results'}
    </button>
  {/if}
  {#if selected}
    <BookDetails {run} row={selected} {openNote} />
    {#if selected.status === 'review' && selectedMatch}
      <button class="mod-cta" on:click={() => review(selected.book)}>Review this match</button>
    {/if}
  {:else}
    {#if !browsing}
      <div class="overview" aria-live="polite">
        <span
          class="seal"
          class:warn={summary.warning || run.cancelled}
          use:setIcon={run.cancelled ? 'x' : summary.warning ? 'alert-triangle' : 'check'}
        />
        <div>
          <h2>{summary.title}</h2>
          <p>
            {count(summary.rows.length, 'book')} · {source} · {time}{#if summary.emptyNotes && summary.added}
              · {count(summary.emptyNotes, 'book note')} without highlights{:else if !summary.emptyNotes && (run.cancelled || run.error || !summary.added)}
              · {summary.added.toLocaleString()} added{/if}
          </p>
        </div>
      </div>
      {#if run.error || run.warning || summary.failures.length || summary.unavailable}
        <div class="warning" role="alert">
          {#if run.error}<p>{run.error}</p>{/if}
          {#if run.warning}<p>{run.warning}</p>{/if}
          {#if summary.unavailable}<p>
              Amazon could not display {count(summary.unavailable, 'highlight')}.
            </p>{/if}
          {#if summary.failures.length && !run.error}
            <p>
              <strong>{summary.failures[0].book.title}</strong> · {summary.failures[0].reason}
            </p>
            {#if summary.failures.length > 1}<p>
                See Failed for all {summary.failures.length} errors.
              </p>{/if}
          {/if}
        </div>
      {/if}
    {/if}
    <div class="find">
      <span use:setIcon={'search'} />
      <input
        type="search"
        placeholder={group ? 'Search these books' : 'Find a book by title or author'}
        aria-label="Find a book"
        bind:this={field}
        bind:value={query}
        on:input={resetPage}
      />
    </div>
    {#if browsing}
      <div class="line" aria-live="polite">
        <strong>{group?.label ?? 'Search results'}</strong><small
          >{count(entries.length, 'book')}</small
        >
      </div>
      {#if entries.length}
        <div class="results-list" bind:this={list}>
          {#each entries.slice(0, limit) as row, i (row.book)}
            <button class="flat entry" on:click={() => inspect(row, i)}>
              <span
                class="badge"
                data-kind={row.status}
                use:setIcon={categories[row.status].icon}
              />
              <span class="identity"
                ><strong>{row.book.title}</strong><small
                  >{row.book.author || 'Unknown author'}{row.book.asin
                    ? ' · ' + row.book.asin
                    : ''}</small
                ></span
              >
              <small class="tag"
                >{row.added
                  ? row.added.toLocaleString() + ' added'
                  : categories[row.status].label}</small
              >
              <span class="arrow" use:setIcon={'chevron-right'} />
            </button>
          {/each}
          {#if entries.length > limit}<button class="more" on:click={() => (limit += pageSize)}
              >Show more books</button
            >{/if}
        </div>
      {:else}
        <div class="empty" role="status">
          <strong>No matching books</strong>
          {#if group}<p>Try searching across all results.</p>
            <button
              on:click={() => {
                filter = undefined;
                field.focus();
              }}>Search all results</button
            >
          {:else}<p>{missingHint(run)}</p>{/if}
        </div>
      {/if}
    {:else}
      {#if summary.rows.length}
        <div class="groups">
          {#each summary.groups as item}
            <button
              class="flat entry"
              data-outcome={item.status}
              on:click={() => choose(item.status)}
            >
              <span class="badge" data-kind={item.status} use:setIcon={item.icon} />
              <span class="identity">{item.label}</span>
              <strong class="total">{item.rows.length.toLocaleString()}</strong>
              <span class="arrow" use:setIcon={'chevron-right'} />
            </button>
          {/each}
        </div>
      {:else if !run.error && !run.cancelled}<p>{missingHint(run)}</p>{/if}
      {#if pending}
        <div class="review">
          <strong
            >{pending} possible book {pending === 1
              ? 'match'
              : 'matches'}{#if previousMatches}<small
                >Includes {previousMatches} from an earlier sync</small
              >{/if}</strong
          >
          <button class="mod-cta" on:click={() => review()}>Review matches</button>
        </div>
      {/if}
      <slot />
      <MetadataProgress />
      <div class="actions">
        {#if !pending && !canRetry && !$metadata.paused && $metadata.completed < $metadata.total}
          <button class="mod-cta" on:click={onBackground}>Continue in background</button>
        {:else}
          <button class:mod-cta={!pending && !canRetry} on:click={onDone}
            >{pending && !canRetry ? 'Review later' : 'Done'}</button
          >
        {/if}
        {#if canRetry}<button class="mod-cta" on:click={onRetry}
            >{amazon
              ? run.warning
                ? 'Retry sync'
                : 'Retry failed books'
              : html
              ? 'Choose HTML files'
              : 'Choose file again'}</button
          >{/if}
      </div>
    {/if}
  {/if}
</div>

<style>
  .run-results {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    overflow-wrap: anywhere;
    font-size: var(--font-ui-medium);
    color: var(--text-normal);
  }
  .overview,
  .line,
  .entry,
  .actions,
  .review,
  .back,
  .badge,
  .arrow,
  .find > span,
  .seal {
    display: flex;
    align-items: center;
  }
  .overview {
    gap: 13px;
  }
  .seal {
    flex: none;
    justify-content: center;
    width: 42px;
    height: 42px;
    border-radius: 50%;
    color: var(--text-success);
    background: rgba(var(--color-green-rgb), 0.12);
    --icon-size: 22px;
  }
  .seal.warn,
  .warning {
    background: rgba(var(--color-orange-rgb), 0.11);
  }
  .seal.warn {
    color: var(--text-warning);
  }
  h2,
  p {
    margin: 0;
    line-height: 1.4;
  }
  h2 {
    font-size: var(--font-ui-large);
  }
  small,
  p,
  .warning,
  .review {
    font-size: var(--font-ui-small);
  }
  small,
  p {
    color: var(--text-muted);
  }
  .overview p {
    margin-top: 3px;
  }
  .warning,
  .review {
    padding: 8px 10px;
    border-radius: var(--radius-m);
  }
  .warning {
    max-height: 9em;
    overflow: auto;
    user-select: text;
  }
  .warning p {
    color: var(--text-normal);
  }
  .warning p + p {
    margin-top: 5px;
  }
  .find {
    position: relative;
  }
  .find > span {
    position: absolute;
    inset-inline-start: 12px;
    top: 50%;
    transform: translateY(-50%);
    color: var(--text-muted);
    --icon-size: 16px;
    pointer-events: none;
  }
  .find input {
    width: 100%;
    height: 36px;
    padding-inline-start: 36px;
    background: var(--background-primary);
    font-size: var(--font-ui-medium);
  }
  .groups {
    border: 1px solid var(--background-modifier-border);
    border-radius: var(--radius-l);
    overflow: hidden;
  }
  .flat {
    height: auto;
    white-space: normal;
    background: transparent;
    box-shadow: none;
    text-align: start;
    color: var(--text-normal);
    font-weight: var(--font-normal);
    cursor: pointer;
    justify-content: flex-start;
  }
  .flat:hover {
    background: var(--background-modifier-hover);
  }
  .flat:focus-visible {
    box-shadow: inset 0 0 0 2px var(--interactive-accent);
  }
  .entry {
    width: 100%;
    gap: 10px;
    padding: 7px 12px;
    border-radius: 0;
    font-size: var(--font-ui-medium);
  }
  .entry + .entry {
    border-top: 1px solid var(--background-modifier-border);
  }
  .entry:hover .arrow {
    color: var(--text-normal);
  }
  .total,
  .tag {
    font-variant-numeric: tabular-nums;
    text-align: end;
  }
  .tag {
    flex: none;
    max-width: 32%;
    font-size: var(--font-ui-smaller);
  }
  .identity {
    flex: 1;
    min-width: 0;
    line-height: 1.4;
  }
  .review small {
    display: block;
  }
  .identity small {
    display: block;
    margin-top: 2px;
  }
  .badge {
    width: 28px;
    height: 28px;
    flex: none;
    border-radius: var(--radius-m);
    justify-content: center;
    background: var(--background-secondary);
    color: var(--text-muted);
    --icon-size: 16px;
  }
  [data-kind='updated'] {
    color: var(--text-success);
    background: rgba(var(--color-green-rgb), 0.12);
  }
  [data-kind='review'] {
    color: var(--text-accent);
    background: rgba(var(--interactive-accent-rgb), 0.12);
  }
  [data-kind='failed'] {
    color: var(--text-error);
    background: rgba(var(--color-red-rgb), 0.12);
  }
  .arrow,
  .back span {
    flex: none;
    color: var(--text-faint);
    --icon-size: 16px;
  }
  .back {
    justify-self: start;
    padding: 5px 6px 5px 0;
    gap: 6px;
    color: var(--text-muted);
  }
  .back span {
    display: flex;
    color: inherit;
  }
  .line,
  .review {
    justify-content: space-between;
  }
  .review {
    gap: 8px;
    flex-wrap: wrap;
    background: rgba(var(--interactive-accent-rgb), 0.1);
  }
  .results-list {
    max-height: 48vh;
    overflow: auto;
    overscroll-behavior: contain;
  }
  .results-list .entry {
    padding-inline: 6px;
  }
  .more {
    display: block;
    margin: 8px auto;
  }
  .actions {
    gap: 8px;
    flex-wrap: wrap;
  }
  .actions button {
    flex: 1 1 auto;
    min-height: 36px;
  }
  .empty {
    padding: 18px 10px;
    text-align: center;
  }
  .empty p {
    margin: 6px auto 12px;
    max-width: 36em;
  }
  @media (max-width: 420px) {
    .results-list .badge {
      display: none;
    }
    .entry {
      gap: 6px;
    }
    .review button {
      width: 100%;
    }
  }
</style>
