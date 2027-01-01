// Run with node scripts/obsidian/run.mjs out scripts/obsidian/clean-markdown.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

let tracking;
export function prepare(plugin) {
  tracking = path.join(plugin, 'tracking');
}

const entry = (title, location, text) =>
  [
    title + ' (Ada Example)',
    '- Your Highlight on Location ' +
      location +
      ' | Added on Monday, January 2, 2023 1:00:00 PM',
    '',
    text,
    '==========',
    '',
  ].join('\n');

export default async function (o) {
  const file = path.join(o.vault, 'My Clippings.txt');
  const read = (name) =>
    o.evaluate(`
    const f=app.vault.getMarkdownFiles().find(f=>f.basename.includes(${JSON.stringify(name)}));
    return await app.vault.read(f)`);
  const sync = async (rows, expected = 'Sync complete') => {
    await o.command('kindle-sync');
    fs.writeFileSync(file, rows);
    await o.importClippings(file);
    await o.expect(expected);
  };
  const toggle = async () => {
    await o.closeModals();
    await o.openSettings();
    const settings = await o.settingsWindow();
    try {
      await o.settingsPage(settings, 'Notes and highlights');
      await settings.click('[data-key="includeBlockIds"] .checkbox-container');
    } finally {
      settings.close();
      await o.closeSettings();
    }
  };
  const first = entry('Clean book', '70', 'A sentence worth keeping.');
  const opening = entry('Clean book', '10', 'An earlier discovery.');
  const linked = entry('Linked book', '75', 'A shareable passage.');
  await sync(first);
  const initial = await read('Clean book');
  assert(!initial.includes('^ref-'));
  assert(initial.includes('kindle-tracking: local-'));
  const updated = first + entry('Clean book', '35', 'A second discovery.');
  await o.closeModals();
  await sync(updated);
  const ordered = await read('Clean book');
  assert.match(ordered, /A second discovery\.[\s\S]+A sentence worth keeping\./);
  assert(!ordered.includes('^ref-'));
  await toggle();
  await o.evaluate(`const f=app.vault.getMarkdownFiles()[0];
    await app.vault.modify(f, (await app.vault.read(f)).replace('A sentence worth keeping.', 'My personal rewrite.') + '\\nMy journal entry.\\n');
    await app.vault.rename(f, 'Renamed.md')`);
  await sync(updated + opening + linked);
  const clean = await read('Renamed');
  assert(!clean.includes('^ref-') && !clean.includes('A sentence worth keeping.'));
  assert(clean.includes('My personal rewrite.'));
  assert(clean.indexOf('An earlier discovery.') > clean.indexOf('My journal entry.'));
  assert((await read('Linked book')).includes('^ref-'));
  await toggle();
  const all =
    updated + opening + linked + entry('Linked book', '2', 'Earlier in the linked book.');
  await sync(all);
  assert.equal(await read('Renamed'), clean);
  const refs = await read('Linked book');
  assert.equal(refs.match(/\^ref-/g).length, 2);
  assert(refs.indexOf('Earlier in the linked book.') < refs.indexOf('A shareable passage.'));
  await o.closeModals();
  await o.openNote('Renamed.md');
  await o.evaluate(`const leaf=app.workspace.activeLeaf, view=leaf.getViewState();
    view.state.mode='source';view.state.source=true;await leaf.setViewState(view)`);
  await o.expect('My personal rewrite.');
  await o.screenshot('clean-note');
  const snapshot = path.join(tracking, clean.match(/local-[a-f0-9]{32}/)[0] + '.json');
  const backup = snapshot + '.backup';
  assert(!fs.readFileSync(snapshot, 'utf8').includes('earlier discovery'));
  fs.renameSync(snapshot, backup);
  const more =
    all +
    entry('Clean book', '100', 'The last passage.') +
    entry('Linked book', '96', 'Still syncing.');
  await sync(more, 'Import history is missing');
  assert.equal(await read('Renamed'), clean);
  assert((await read('Linked book')).includes('Still syncing.'));
  await o.screenshot('missing-history');
  await o.closeModals();
  fs.renameSync(backup, snapshot);
  await sync(more);
  const recovered = await read('Renamed');
  assert.equal(recovered.split('The last passage.').length, 2);
  assert(!recovered.includes('^ref-'));
  await o.closeModals();
  await sync(more);
  assert.equal(await read('Renamed'), recovered);
  console.log(
    'Clean default, reading order, mixed modes, rename, edits, append, missing history and recovery passed'
  );
}
