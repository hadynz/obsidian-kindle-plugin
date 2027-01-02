<script lang="ts">
  import { settingsStore, fileStore } from '~/store';
  import { isKindleCover } from './cover';

  export let compact = false;
  export let showResults: (() => void) | undefined;
  const positions = [3, 1, 0, 2, 4];
  $: books = positions.map((index) => $fileStore.books[index]);
  $: total = $fileStore.fileCount;
  $: highlights = $fileStore.highlightCount;
  $: last = $settingsStore.lastSyncDate;
</script>

{#if !compact}
<div class="shelf" aria-hidden="true">
  {#each books as book, i}
    <div class="jacket" title={book?.title}>
      <svg viewBox="0 0 128 188">
        {#if i === 0}
          <circle cx="83" cy="96" r="34" fill="#f8cc94" />
          <path fill="#7fadc3" d="M0 60L66 117L128 89V188H0Z" />
          <path fill="#3a7896" d="M0 98L79 135L128 125V188H0Z" />
          <path fill="#0f3757" d="M0 137L94 157L128 137V188H0Z" />
        {:else if i === 1}
          {#each Array(15) as _, n}
            <ellipse
              cx="69"
              cy="121"
              rx="48"
              ry="16"
              fill="none"
              stroke="#c14c2e"
              stroke-width="2"
              transform="rotate({n * 12} 69 121)"
            />
          {/each}
          <circle cx="69" cy="121" r="10" fill="#233e42" />
        {:else if i === 2}
          {#each Array(42) as _, n}
            <circle
              cx={(n * 73) % 125}
              cy={((n * n * 7) % 127) + 59}
              r={n % 7 === 0 ? 1 : 0.48}
              fill="#f9e9c1"
            />
          {/each}
          <circle cx="66" cy="111" r="41" fill="#f0815e" />
          <circle cx="78" cy="98" r="33" fill="#f6b17d" />
          <g transform="rotate(-28 66 111)" fill="none" stroke="#ffedd1">
            <ellipse cx="66" cy="111" rx="72" ry="13" />
            <ellipse cx="66" cy="111" rx="79" ry="17" />
          </g>
        {:else if i === 3}
          <path d="M0 106 Q50 60 128 89V188H0" fill="#687e60" />
          <path d="M0 148Q60 116 128 116V188H0" fill="#274e40" />
          <g stroke="#1e4839" stroke-width="2" fill="#1e4839" transform="rotate(22 76 106)">
            <path d="M73 46V191" />
            {#each Array(5) as _, n}
              <path
                d="M73 {75 + 19 * n} q-25 -2 -33 -26 q26 3 33 26 M73 {82 +
                  19 * n} q25 -2 33 -26 q-26 3 -33 26"
              />
            {/each}
          </g>
        {:else}
          <path fill="#fce7bc" d="M0 50Q94 50 94 131V188H0Z" />
          <path fill="#b74242" d="M128 75Q35 75 35 155V188H128Z" />
          <circle cx="87" cy="142" r="29" fill="#ffcd78" />
        {/if}
      </svg>
      {#if book}
        <span>{book.title}</span>
        {#if book.imageUrl && isKindleCover(book.imageUrl)}
          {#key book.imageUrl}
            <img
              src={book.imageUrl}
              alt=""
              {...{ referrerpolicy: 'no-referrer' }}
              on:error={(e) => (e.currentTarget.hidden = true)}
            />
          {/key}
        {/if}
      {/if}
    </div>
  {/each}
</div>
{/if}
<div class="stats">
  {#if total}
    <h2>
      {total.toLocaleString()}
      {total === 1 ? 'book' : 'books'} · {highlights.toLocaleString()}
      {highlights === 1 ? 'highlight' : 'highlights'}
    </h2>
  {:else}
    <h2>Bring your highlights <span>into Obsidian</span></h2>
  {/if}
  {#if last}
    <span title={last.toLocaleString()}>Last synced {window.moment(last).fromNow()}</span>
  {:else if !total}
    Choose a source and a folder to get started.
  {/if}
  {#if showResults}
    <button class="last" on:click={showResults}>View last sync results</button>
  {/if}
</div>

<style>
  .last {
    display: block;
    margin: 5px auto 0;
    background: transparent;
    box-shadow: none;
    padding: 2px 6px;
    height: auto;
    color: var(--text-accent);
    font-size: var(--font-ui-small);
    cursor: pointer;
  }
  .last:hover {
    text-decoration: underline;
  }
  .shelf {
    display: flex;
    justify-content: center;
    align-items: flex-end;
    padding: 17px 0 29px;
    font-size: min(17.5vw, 90px, 13vh);
    font-size: min(20cqi, 90px, 13vh);
  }
  .jacket {
    width: 1em;
    aspect-ratio: 128 / 188;
    margin: 0 -0.087em;
    position: relative;
    transform-origin: center 90%;
    border-radius: 2px 4px 4px 2px;
    overflow: hidden;
    box-shadow: 0 4px 9px #100e2340, 0 0 0 1px #100e2310;
    background: #192839;
    color: #fff1d8;
    z-index: 3;
  }
  .jacket::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(90deg, #0003, #fff2 4%, #0002 5%, transparent 8%);
  }
  .jacket:nth-child(1) {
    background: #153b62;
    transform: rotate(-11deg) scale(0.86) translateY(6%);
    z-index: 1;
  }
  .jacket:nth-child(2) {
    background: #f4cc66;
    color: #1d3034;
    transform: rotate(-6deg) scale(0.94) translateY(3%);
    z-index: 2;
  }
  .jacket:nth-child(4) {
    background: #b6c7a1;
    color: #173d30;
    transform: rotate(6deg) scale(0.94) translateY(3%);
    z-index: 2;
  }
  .jacket:nth-child(5) {
    background: #ef714f;
    color: #562629;
    transform: rotate(11deg) scale(0.86) translateY(6%);
    z-index: 1;
  }
  .jacket img,
  .jacket svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .jacket span {
    position: absolute;
    inset: 7% 10% auto;
    font: bold 0.15em/1.1 Georgia, serif;
    text-align: center;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .stats {
    text-align: center;
    font-size: min(var(--font-ui-medium), max(14px, 5cqi));
    color: var(--text-muted);
    margin-bottom: 22px;
  }
  .stats h2 span {
    white-space: nowrap;
  }
  .stats h2 {
    color: var(--text-normal);
    font-size: clamp(20px, 6cqi, 26px);
    letter-spacing: -0.035em;
    line-height: 1.22;
    margin: 0 0 5px;
  }
</style>
