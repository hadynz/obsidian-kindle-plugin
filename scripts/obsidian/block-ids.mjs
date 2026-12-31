// Run with node scripts/obsidian/run.mjs out scripts/obsidian/block-ids.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// An existing installation that hid IDs must still be opted in on upgrade.
export function prepare(plugin) {
  fs.writeFileSync(path.join(plugin, 'data.json'), JSON.stringify({ hideBlockIds: true }));
}

export default async function (o) {
  const legacy = '^ref-1252';
  const current = '^ref-53873-l356-ffddffddffddffddffdd-2';
  const passages = [
    '# Highlights',
    '',
    'The first passage. ' + legacy,
    '',
    'Another passage. ' + current,
    '',
    '> Quoted passage. ^ref-333',
    '',
    '> [!note] My note ^ref-334',
    '> Standalone thought.',
    '',
    'My own reference. ^ref-research',
    '',
    '```',
    'Example ^ref-6543',
    '```',
  ];
  const note = [
    '---',
    "kindle-bookId: '123'",
    'kindle-title: Reading',
    '---',
    ...passages,
  ].join('\n');

  for (const [path, body] of [
    ['Reading.md', note],
    ['Personal.md', passages.join('\n')],
  ]) {
    await o.evaluate(
      'await app.vault.create(' + JSON.stringify(path) + ',' + JSON.stringify(body) + ')'
    );
  }

  const visible = () =>
    o.evaluate(
      "return document.querySelector('.workspace-leaf.mod-active .view-content').innerText"
    );
  const check = (marker, shown) =>
    o.until(
      (shown ? 'visible ' : 'hidden ') + marker,
      async () => {
        const text = await visible();
        return text.includes('Another passage.') && text.includes(marker) === shown;
      },
      5
    );
  const mode = (source) =>
    o.evaluate(`
    const leaf = app.workspace.activeLeaf, view = leaf.getViewState();
    view.state.mode = 'source';
    view.state.source = ${source};
    await leaf.setViewState(view);
  `);

  await o.openNote('Reading.md');
  await mode(false);
  await check(legacy, false);
  await check(current, false);
  await check('^ref-333', false);
  await check('^ref-334', false);
  await check('^ref-research', true);
  await check('^ref-6543', true);
  await o.screenshot('live-preview');

  await o.evaluate(
    'const e=app.workspace.activeLeaf.view.editor; e.focus(); e.setCursor({line:6,ch:1})'
  );
  await check(legacy, true);
  await check(current, false);
  await o.screenshot('edit-passage');

  await mode(true);
  await check(current, true);
  await o.screenshot('source');
  await mode(false);
  await check(current, false);

  await o.openSettings();
  const settings = await o.window((w) => w.title.startsWith('Settings'));
  try {
    await settings.click('.ks-nav [data-tab="Notes"]');
    for (const show of [true, false]) {
      await settings.click('[data-key="hideBlockIds"] .checkbox-container');
      await check(current, show);
    }
  } finally {
    settings.close();
    await o.closeSettings();
  }
  assert.equal(
    await o.evaluate("return await app.vault.read(app.vault.getFileByPath('Reading.md'))"),
    note
  );
  await o.openNote('Personal.md');
  await mode(false);
  await check(legacy, true);
  await check(current, true);
  console.log(
    'Live Preview, edited line, Source, settings toggle, file contents and unrelated note passed'
  );
}
