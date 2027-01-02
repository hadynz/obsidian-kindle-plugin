<script lang="ts">
  import { setIcon } from 'obsidian';
  import { isKindleCover } from './cover';
  export let imageUrl: string | undefined;
  export let small = false;
</script>

<div class="cover" class:small aria-hidden="true">
  <span use:setIcon={'book-open'} />
  {#if imageUrl && isKindleCover(imageUrl)}
    {#key imageUrl}
      <img
        src={imageUrl}
        alt=""
        {...{ referrerpolicy: 'no-referrer' }}
        on:error={(e) => (e.currentTarget.hidden = true)}
      />
    {/key}
  {/if}
</div>

<style>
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
  .cover.small {
    width: 33px;
    height: 46px;
  }
  span {
    display: flex;
    --icon-size: 16px;
  }
</style>
