<script lang="ts">
  import { App, setIcon } from 'obsidian';
  import { onMount, onDestroy } from 'svelte';
  import { BookMatchesModal } from '~/settings/bookMatches';
  import type SyncManager from '~/sync/syncManager';
  import type { PendingMatch } from '~/sync/syncManager/matches';
  import type { Choice, Comparison, Outcome } from '~/sync/syncManager/review';
  import { store } from '../store';

  export let app: App;
  export let manager: SyncManager;
  export let matches: PendingMatch[];
  export let back: () => void;
  export let done: () => void;

  type Row = {
    match: PendingMatch;
    pick: number;
    choice?: 'same' | 'separate';
    remember: boolean;
    comparison?: Comparison;
    problem?: string;
  };
  let rows: Row[] = matches.map((match) => ({ match, pick: 0, remember: true }));
  const count = (n: number) => `${n.toLocaleString()} highlight${n === 1 ? '' : 's'}`;
  let step = 0;
  let loading = false;
  let busy = false;
  let error = '';
  let page: 'review' | 'summary' | 'finished' = 'review';
  let results: Outcome[] = [];
  let generation = 0;
  let closed = false;
  onDestroy(() => {
    closed = true;
    generation++;
  });
  let root: HTMLElement;
  $: row = rows[step];
  $: incoming = row.match.book;
  $: candidate = row.match.candidates[row.pick];
  $: comparison = row.comparison;
  $: selected = rows.filter((r) => r.choice);
  $: total = selected.reduce(
    (n, r) => n + (r.choice === 'same' ? r.comparison?.added ?? 0 : r.match.highlights.length),
    0
  );
  $: summary = rows.map((r) => ({ ...r, result: results.find((o) => o.match === r.match) }));
  $: added = results.reduce((n, r) => n + r.added, 0);

  function openPage(next: typeof page, title: string) {
    page = next;
    store.title(title);
    error = '';
    if (root) root.parentElement.scrollTop = 0;
  }

  async function show(i: number, pick = rows[i].pick) {
    openPage('review', 'Review matches');
    step = i;
    const ticket = ++generation;
    const r = rows[i];
    if (r.pick !== pick) r.choice = undefined;
    r.pick = pick;
    r.comparison = undefined;
    r.problem = '';
    rows[i] = r;
    loading = true;
    try {
      const target = r.match.candidates[pick];
      if (!target)
        throw new Error(
          'The saved note is missing. Check the highlights folder or create a separate note.'
        );
      const preview = await manager.compareMatch(r.match, target);
      if (ticket === generation) rows[i].comparison = preview;
    } catch (e) {
      if (ticket === generation) {
        rows[i].problem = e instanceof Error ? e.message : String(e);
        rows[i].choice = undefined;
      }
    } finally {
      if (ticket === generation) loading = false;
    }
  }
  onMount(() => {
    void show(0);
  });
  function next(skip = false) {
    if (skip) rows[step].choice = undefined;
    if (step === rows.length - 1) openPage('summary', 'Review choices');
    else void show(step + 1);
  }

  async function apply() {
    if (busy) return;
    if (!selected.length) {
      back();
      return;
    }
    busy = true;
    try {
      if (selected.some((r) => r.choice === 'same' && !r.comparison))
        throw new Error('Review the selected note again.');
      const choices: Choice[] = selected.map((r) => ({
        match: r.match,
        remember: r.remember,
        target: r.choice === 'same' ? r.comparison : undefined,
      }));
      results = await manager.applyMatches(choices);
      store.reviewed(results);
      if (closed) return;
      openPage(
        'finished',
        results.some((r) => r.error) ? 'Review finished with errors' : 'Sync complete'
      );
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }
</script>

<div class="book-review" bind:this={root}>
  {#if page === 'review'}
    <div class="line">
      <h2>Same book?</h2>
      <span>{step + 1} of {rows.length}</span>
    </div>
    <progress max={rows.length} value={step + 1} aria-label="Books reviewed" />
    <p>
      {row.match.candidates.length > 1
        ? 'Several notes look similar. Choose one to compare.'
        : 'Check the titles and shared highlights before deciding.'}
    </p>
    <div class="compare">
      <div class="entry">
        <span class="cover" use:setIcon={'book-open'} />
        <div>
          <small
            >Incoming · {incoming.asin
              ? 'Amazon Kindle'
              : row.match.mode === 'kindle-html'
              ? 'Kindle HTML'
              : 'My Clippings'}</small
          >
          <strong>{incoming.title}</strong>
          <small
            >{incoming.author || 'Unknown author'} · {count(
              row.match.highlights.length
            )}</small
          >
        </div>
      </div>
      {#if candidate}
        <div class="entry">
          <span class="cover" use:setIcon={'file-text'} />
          <div>
            <small>Existing note</small>
            {#if row.match.candidates.length > 1}
              <select
                aria-label="Existing note"
                value={row.pick}
                on:change={(event) => show(step, event.currentTarget.selectedIndex)}
              >
                {#each row.match.candidates as option, i}<option value={i}
                    >{option.file.path}</option
                  >{/each}
              </select>
            {:else}<small>{candidate.file.path}</small>{/if}
            <strong>{candidate.book.title || candidate.file.basename}</strong>
            <small
              >{candidate.book.author || 'Unknown author'}{#if comparison}
                · {count(comparison.count)}{/if}</small
            >
          </div>
        </div>
      {/if}
    </div>
    <div aria-live="polite">
      {#if loading}Checking highlights…
      {:else if row.problem}<p role="alert">{row.problem}</p>
      {:else if comparison}
        <div class="evidence" class:positive={comparison.added < row.match.highlights.length}>
          {#if comparison.added < row.match.highlights.length}<span
              use:setIcon={'check'}
            />{/if}
          {row.match.highlights.length - comparison.added} matching · {comparison.added} new
        </div>
      {/if}
    </div>
    <label class="option" class:selected={row.choice === 'same'}>
      <input
        type="radio"
        name="target"
        checked={row.choice === 'same'}
        disabled={!comparison || loading}
        on:change={() => (rows[step].choice = 'same')}
      />
      <span
        ><strong>Use existing note</strong><small
          >{comparison
            ? comparison.added
              ? 'Add ' + count(comparison.added) + ' and preserve your edits.'
              : 'All highlights are already in this note.'
            : 'Check the existing note before importing.'}</small
        ></span
      >
    </label>
    <label class="option" class:selected={row.choice === 'separate'}>
      <input
        type="radio"
        name="target"
        checked={row.choice === 'separate'}
        on:change={() => (rows[step].choice = 'separate')}
      />
      <span
        ><strong>Keep separate</strong><small
          >Create a new note with {count(row.match.highlights.length)}.</small
        ></span
      >
    </label>
    <label class="remember"
      ><input type="checkbox" bind:checked={rows[step].remember} /> Remember this choice for future
      syncs</label
    >
    <div class="buttons">
      <button class="mod-muted" on:click={() => (step ? show(step - 1) : back())}>Back</button>
      <button on:click={() => next(true)} disabled={loading}>Skip for now</button>
      <button class="mod-cta" disabled={loading || !row.choice} on:click={() => next()}
        >{step === rows.length - 1 ? 'Review choices' : 'Next'}</button
      >
    </div>
  {:else}
    <h2>{page === 'finished' ? count(added) + ' added' : count(total) + ' to add'}</h2>
    <p>
      {rows.length - selected.length
        ? rows.length - selected.length + ' skipped for a later sync. '
        : ''}Existing notes keep your edits.
    </p>
    <div class="list">
      {#each summary as r, i}
        <div class="entry">
          <span class="cover" use:setIcon={'file-text'} />
          <div>
            <strong>{r.match.book.title}</strong>
            {#if r.result?.error}<small role="alert">{r.result.error}</small>
            {:else}
              <small
                >{!r.choice
                  ? 'Skipped'
                  : r.choice === 'same'
                  ? r.comparison.path
                  : 'Separate note'}{#if r.choice}
                  · {r.remember
                    ? r.result
                      ? 'Remembered'
                      : 'Remember choice'
                    : 'Once'}{/if}</small
              >
            {/if}
          </div>
          {#if page === 'summary'}<button disabled={busy} on:click={() => show(i)}>Edit</button
            >{/if}
        </div>
      {/each}
    </div>
    {#if error}<p role="alert">{error}</p>{/if}
    <div class="buttons">
      {#if page === 'summary'}
        <button disabled={busy} on:click={() => show(rows.length - 1)}>Back</button>
        <button class="mod-cta" disabled={busy} on:click={apply}
          >{busy ? 'Applying…' : selected.length ? 'Apply choices' : 'Finish'}</button
        >
      {:else}
        <button on:click={() => new BookMatchesModal(app).open()}>Manage book matches</button>
        <button
          class="mod-cta"
          on:click={$store.erroredJobs.length || $store.importWarning ? back : done}
          >Done</button
        >
      {/if}
    </div>
  {/if}
</div>

<style>
  .book-review {
    display: grid;
    gap: 12px;
    overflow-wrap: anywhere;
    font-size: var(--font-ui-medium);
  }
  .book-review > * {
    min-width: 0;
  }
  .line,
  .entry,
  .buttons,
  .remember,
  .option,
  .evidence {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .line {
    justify-content: space-between;
  }
  h2,
  p {
    margin: 0;
  }
  h2 {
    font-size: var(--h4-size);
    line-height: 1.25;
  }
  small,
  .line span,
  p {
    font-size: var(--font-ui-small);
    color: var(--text-muted);
    line-height: 1.42;
  }
  progress {
    width: 100%;
    height: 5px;
  }
  .compare,
  .option {
    border: 1px solid var(--background-modifier-border);
    border-radius: var(--radius-m);
    padding: 0 13px;
  }
  .entry {
    padding: 10px 0;
  }
  .entry + .entry {
    border-top: 1px solid var(--background-modifier-border);
  }
  .entry div {
    flex: 1;
    min-width: 0;
  }
  .cover {
    display: grid;
    place-items: center;
    background: var(--background-secondary);
    height: 42px;
    width: 32px;
    border-radius: var(--radius-s);
    color: var(--text-muted);
  }
  strong,
  small {
    display: block;
  }
  strong {
    font-weight: var(--font-semibold);
    line-height: 1.4;
  }
  select {
    width: 100%;
    margin: 4px 0;
    text-overflow: ellipsis;
  }
  .evidence {
    font-weight: var(--font-medium);
    color: var(--text-muted);
    gap: 6px;
  }
  .positive {
    color: var(--text-success);
  }
  .option {
    align-items: flex-start;
    padding: 10px 12px;
    cursor: pointer;
  }
  .option input {
    margin: 3px 0 0;
  }
  .selected {
    background: color-mix(in srgb, var(--interactive-accent) 9%, transparent);
    border-color: var(--interactive-accent);
  }
  .buttons {
    flex-wrap: wrap;
    justify-content: flex-end;
    margin-top: 5px;
    gap: 8px;
  }
  .buttons button:first-child {
    margin-right: auto;
  }
  [role='alert'] {
    color: var(--text-error);
  }
  .list {
    max-height: 42vh;
    overflow: auto;
  }
  @media (max-width: 450px) {
    .cover {
      display: none;
    }
    .buttons button {
      padding: 4px 8px;
    }
  }
</style>
