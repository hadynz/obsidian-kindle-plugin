<script lang="ts">
  import { setIcon, Vault } from 'obsidian';
  import { onMount, tick } from 'svelte';

  import { highlightsFolderPaths } from '~/settings/highlightsFolderPaths';
  import { createChildFolder, isVaultFolder, matchingFolders, parentPath } from './folders';

  export let vault: Vault;
  export let selected: string;
  export let onCancel: () => void;
  export let onSelect: (path: string) => void;

  let paths = highlightsFolderPaths(vault);
  let current = paths.includes(selected) ? selected : '/';
  let error =
    current === selected ? '' : `Folder “${selected}” is missing. Choose another folder.`;
  let search = '';
  let name = '';
  let editing = false;
  let creating = false;
  let input: HTMLInputElement;
  let list: HTMLDivElement;

  $: parts = current === '/' ? [] : current.split('/');
  $: crumbs = parts.map((part, i) => ({ part, path: parts.slice(0, i + 1).join('/') }));
  $: matches = matchingFolders(paths, current, search);

  onMount(() => input.focus());

  async function browse(path: string) {
    current = path;
    search = name = error = '';
    editing = false;
    await tick();
    input?.focus();
    if (list) list.scrollTop = 0;
  }

  async function newFolder() {
    editing = true;
    error = '';
    await tick();
    input.focus();
  }

  async function create() {
    if (creating) return;
    creating = true;
    try {
      const path = await createChildFolder(vault, current, name);
      paths = highlightsFolderPaths(vault);
      await browse(path);
    } catch (err) {
      error = (err as Error).message;
    } finally {
      creating = false;
    }
  }

  function confirm() {
    if (!isVaultFolder(vault, current)) {
      paths = highlightsFolderPaths(vault);
      error = 'This folder no longer exists. Choose another folder.';
      return;
    }
    onSelect(current);
  }

  function navigate(event: KeyboardEvent, index: number) {
    if (event.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = index + (event.key === 'ArrowDown' ? 1 : -1);
      if (next < 0) input.focus();
      else list.querySelectorAll('button')[next]?.focus();
    } else if (event.key === 'Enter' && index === -1 && matches.length) {
      event.preventDefault();
      browse(matches[0]);
    }
  }
</script>

<div class="kp-folder-browser">
  <nav aria-label="Current folder">
    <button
      class="kp-folder-up"
      aria-label="Go to parent folder"
      disabled={current === '/' || editing}
      on:click={() => browse(parentPath(current))}
    >
      <span use:setIcon={'arrow-up'} />
    </button>
    <button
      class="kp-folder-crumb"
      data-path="/"
      disabled={editing}
      on:click={() => browse('/')}>Vault root</button
    >
    {#each crumbs as { part, path }}
      <span aria-hidden="true" use:setIcon={'chevron-right'} />
      <button
        class="kp-folder-crumb"
        data-path={path}
        disabled={editing}
        on:click={() => browse(path)}>{part}</button
      >
    {/each}
  </nav>

  {#if editing}
    <div class="kp-folder-hint">
      Create a subfolder here, then choose it as your destination.
    </div>
    <form on:submit|preventDefault={create}>
      <input
        type="text"
        bind:this={input}
        bind:value={name}
        aria-label="Folder name"
        placeholder="Folder name"
        readonly={creating}
        on:input={() => (error = '')}
      />
      <button type="submit" class="mod-cta" disabled={creating}>Create</button>
    </form>
  {:else}
    <input
      bind:this={input}
      type="search"
      placeholder="Search folders"
      aria-label="Search folders"
      bind:value={search}
      on:keydown={(event) => navigate(event, -1)}
    />
    <div class="kp-folder-list" bind:this={list}>
      {#each matches as path, i (path)}
        <button
          class="kp-folder-row"
          tabindex={i === 0 ? 0 : -1}
          data-path={path}
          on:click={() => browse(path)}
          on:keydown={(event) => navigate(event, i)}
        >
          <span use:setIcon={'folder'} />
          <span>{search.trim() ? path : path.split('/').pop()}</span>
          <span use:setIcon={'chevron-right'} />
        </button>
      {:else}
        <div class="kp-folder-empty">
          {search.trim() ? 'No matching folders' : 'No subfolders'}
        </div>
      {/each}
    </div>
  {/if}
  {#if error}
    <div role="alert">{error}</div>
  {/if}
  <div class="kp-folder-actions">
    {#if editing}
      <button disabled={creating} on:click={() => browse(current)}>Cancel</button>
    {:else}
      <button class="kp-folder-new" on:click={newFolder}>
        <span use:setIcon={'folder-plus'} />
        New folder
      </button>
      <button on:click={onCancel}>Cancel</button>
      <button class="mod-cta" disabled={!!search.trim()} on:click={confirm}
        >Use this folder</button
      >
    {/if}
  </div>
</div>
