<script lang="ts">
  import { setIcon } from 'obsidian';

  import { currentAmazonRegion } from '~/amazonRegion';
  import { syncCancellation } from '~/sync/syncCancellation';

  import { store } from '../store';
  import { isKindleCover } from './cover';

  export let pending: number;
  export let review: () => void;
  export let onDone: () => void;
  export let onRetry: () => void;

  let copyStatus = '';
  let detailsOpen = false;
  let previousStart: number | undefined;

  function icon(node: HTMLElement, name: string) {
    setIcon(node, name);
    return { update: (next: string) => setIcon(node, next) };
  }

  const count = (n: number, singular: string) =>
    `${n.toLocaleString()} ${singular}${n === 1 ? '' : 's'}`;

  $: complete = $store.status === 'sync:complete';
  $: cancelled = $store.status === 'sync:cancelled';
  $: finished = complete || cancelled;
  $: cancelling = $store.status === 'sync:cancelling';
  $: amazon = $store.syncMode === 'amazon';
  $: failures = $store.erroredJobs.length;
  $: partial = complete && (failures > 0 || Boolean($store.importWarning));
  $: canRetry = partial && (!amazon || failures > 0);
  $: added = $store.highlightsAdded ?? 0;
  $: checked = ($store.syncedCount ?? 0) + failures;
  $: total = $store.totalBooks;
  $: updated = $store.updatedBookCount;
  $: remaining = updated - $store.updatedBooks.length;

  let heading: string;
  $: if (cancelled) heading = 'Sync cancelled';
  else if (complete && added > 0) heading = `${count(added, 'highlight')} added`;
  else if (partial || (complete && pending)) heading = 'No highlights added';
  else if (complete) heading = 'All up to date';
  else if (cancelling) heading = 'Cancelling sync';
  else heading = amazon ? 'Syncing highlights' : 'Importing clippings';

  let caption: string;
  $: if (cancelled) {
    caption = `${added.toLocaleString()} added · ${count(
      $store.syncedCount ?? 0,
      'book'
    )} synced`;
  } else if (complete && (added || failures)) {
    caption = `${count(updated, 'book')} updated`;
    if (failures)
      caption += ` · ${count(failures, 'book')} ${
        failures === 1 ? 'needs' : 'need'
      } attention`;
  } else if (complete) {
    caption = `0 added · ${count($store.remoteBookCount ?? checked, 'book')} checked`;
  } else {
    caption = amazon ? 'Amazon Kindle Notebook' : 'My Clippings.txt';
  }

  let activity: string;
  $: if (cancelling) activity = 'Finishing the current step…';
  else if ($store.status === 'sync:login')
    activity = `Connecting to ${currentAmazonRegion().hostname}…`;
  else if ($store.currentJob) activity = $store.currentJob.book.title;
  else if ($store.status === 'sync:fetching-books') activity = 'Checking your Kindle library…';
  else activity = amazon ? 'Opening your Kindle notebook…' : 'Reading your clippings…';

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

  // A retry may start without unmounting the modal.
  $: if ($store.syncStartedAt !== previousStart) {
    previousStart = $store.syncStartedAt;
    detailsOpen = false;
    copyStatus = '';
  }
</script>

<div class="result">
  <div class="summary" aria-live="polite">
    <span
      class="status"
      class:success={complete && !partial}
      class:warn={partial}
      class:pending={!finished && !cancelling}
      aria-hidden="true"
    >
      <span
        use:icon={partial
          ? 'alert-triangle'
          : cancelled || cancelling
          ? 'x'
          : complete
          ? 'check'
          : 'refresh-cw'}
      />
    </span>
    <h2>{heading}</h2>
    <p>{caption}</p>
  </div>

  {#if !finished}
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
  {/if}

  {#if $store.importWarning || failures}
    <div class="warnings" role="alert">
      {#if $store.importWarning}<p>{$store.importWarning}</p>{/if}
      {#each $store.erroredJobs as { book, reason }}
        <p><strong>{book.title}{book.author ? ` · ${book.author}` : ''}</strong>{reason}</p>
      {/each}
    </div>
  {/if}

  {#if finished && updated}
    <ul class="books">
      {#each $store.updatedBooks as { book, added: bookAdded }}
        <li>
          <span class="cover" aria-hidden="true">
            <span use:icon={'book-open'} />
            {#if book.imageUrl && isKindleCover(book.imageUrl)}
              <img
                src={book.imageUrl}
                {...{ referrerpolicy: 'no-referrer' }}
                alt=""
                on:error={(event) => (event.currentTarget.hidden = true)}
              />
            {/if}
          </span>
          <span class="book"
            ><strong>{book.title}</strong>{#if book.author}<small>{book.author}</small
              >{/if}</span
          >
          <span class="added">{bookAdded.toLocaleString()} added</span>
        </li>
      {/each}
    </ul>
    {#if remaining > 0}<p class="more">And {count(remaining, 'more book')}</p>{/if}
  {/if}

  {#if finished && pending}
    <div class="matches">
      <strong>{pending} possible book {pending === 1 ? 'match' : 'matches'}</strong>
      <p>
        {pending === 1 ? 'This book may' : 'These books may'} already be in your vault. Review before
        importing.
      </p>
      <button class="mod-cta" on:click={review}>Review matches</button>
    </div>
  {/if}

  {#if $store.activityLog.length}
    <details bind:open={detailsOpen}>
      <summary>Sync details</summary>
      {#if detailsOpen}
        {#if finished}
          <p class="log-summary">
            {count(checked, 'book')} checked · {count(
              $store.highlightsSynced ?? 0,
              'highlight'
            )} checked · {added.toLocaleString()} added{#if $store.syncDurationMs != null}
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

  <div class="actions">
    {#if canRetry}
      <button on:click={onDone}>Done</button>
      <button class="mod-cta" on:click={onRetry}
        >{amazon ? 'Retry failed books' : 'Choose file again'}</button
      >
    {:else if finished}
      <button class:mod-cta={!pending} on:click={onDone}
        >{pending ? 'Review later' : 'Done'}</button
      >
    {:else}
      <button
        class="mod-warning"
        disabled={cancelling}
        on:click={() => syncCancellation.cancel()}
        >{cancelling ? 'Cancelling…' : 'Cancel sync'}</button
      >
    {/if}
  </div>
</div>

<style>
  .matches {
    background: color-mix(in srgb, var(--interactive-accent) 11%, var(--background-primary));
    padding: 14px 16px;
    border-radius: var(--radius-m);
  }
  .matches p {
    margin: 4px 0 12px;
    font-size: var(--font-ui-small);
  }
  .matches button {
    width: 100%;
  }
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
  .status > span,
  .cover > span {
    display: flex;
  }
  .status {
    --icon-size: 22px;
  }
  .success {
    color: var(--text-success);
    background: rgba(var(--color-green-rgb), 0.12);
  }
  .warn {
    color: var(--text-warning);
    background: rgba(var(--color-orange-rgb), 0.12);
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
  .progress-label,
  small,
  summary,
  .more,
  .log-summary,
  .copy {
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
  .progress-label,
  .log > div {
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }
  .progress-label {
    margin-top: 8px;
  }
  .progress-label span + span,
  .added,
  .log small {
    flex: none;
    font-variant-numeric: tabular-nums;
  }
  .warnings {
    padding: 12px;
    color: var(--text-normal);
    background: rgba(var(--color-orange-rgb), 0.1);
    border-radius: var(--radius-m);
    max-height: 12em;
    overflow-y: auto;
  }
  .warnings p,
  .more {
    margin: 0;
    font-size: var(--font-ui-small);
  }
  .warnings p + p {
    margin-top: 8px;
  }
  .warnings strong,
  .book strong,
  .book small {
    display: block;
  }
  .books {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .books li {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 9px 0;
  }
  .books li + li {
    border-top: 1px solid var(--background-modifier-border);
  }
  .cover {
    --icon-size: 16px;
    position: relative;
    width: 29px;
    height: 40px;
    flex: none;
    display: grid;
    place-items: center;
    overflow: hidden;
    border-radius: 3px;
    border-inline-start: 3px solid var(--background-modifier-border);
    background: var(--background-secondary);
    color: var(--text-muted);
  }
  .cover img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .book {
    flex: 1;
    min-width: 0;
    font-size: var(--font-ui-medium);
  }
  .book small {
    margin-top: 2px;
  }
  .added {
    padding: 3px 7px;
    border-radius: var(--radius-s);
    background: var(--background-secondary);
    color: var(--text-normal);
    font-size: var(--font-ui-smaller);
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
  .copy,
  .actions {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .copy {
    margin-top: 8px;
  }
  .actions {
    flex-wrap: wrap;
  }
  .actions button {
    flex: 1 1 auto;
    min-height: 38px;
  }
</style>
