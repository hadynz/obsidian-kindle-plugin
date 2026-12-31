// Run with node scripts/obsidian/run.mjs out scripts/obsidian/clippings.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Exercise location-based insertion in a vault that uses block references.
export function prepare(plugin) {
  fs.writeFileSync(
    path.join(plugin, 'data.json'),
    JSON.stringify({ includeBlockIds: true, appearance: {} })
  );
}

const entry = (location, text, type = 'Highlight') =>
  [
    'Reading Notes (Ada Example)',
    '- Your ' +
      type +
      ' on Location ' +
      location +
      ' | Added on Monday, January 2, 2023 1:00:00 PM',
    '',
    text,
    '==========',
    '',
  ].join('\n');

export default async function (o) {
  const folder = 'lit/Highlights/Kindle/2026';
  await o.openSettings();
  const settings = await o.settingsWindow();
  const click = (page, selector) =>
    page.evaluate('document.querySelector(' + JSON.stringify(selector) + ').click()');
  const enter = (page, value) =>
    page.evaluate(
      'const input=document.querySelector(".kp-folder-picker input");input.value=' +
        JSON.stringify(value) +
        ';input.dispatchEvent(new Event("input", {bubbles:true}))'
    );
  try {
    await o.settingsPage(settings, 'Library');
    await settings.evaluate(
      "Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Browse').click()"
    );
    await o.until(
      'folder picker in settings',
      () => settings.evaluate("return !!document.querySelector('.kp-folder-picker input')"),
      5
    );
    await enter(settings, 'highlights/kindle');
    await click(settings, '.kp-folder-row[data-path="lit/Highlights/Kindle"]');
    await click(settings, '.kp-folder-actions .mod-cta');
    assert(
      await settings.evaluate(
        "return document.body.innerText.includes('lit/Highlights/Kindle')"
      )
    );
    await settings.screenshot('nested-folder');
  } finally {
    settings.close();
  }

  await o.command('kindle-sync');
  await o.expect('lit / Highlights / Kindle');
  await click(o, '.destination');
  await click(o, '.kp-folder-crumb[data-path="/"]');
  await o.screenshot('browse');
  await click(o, '.kp-folder-row[data-path="lit"]');
  await click(o, '.kp-folder-row[data-path="lit/Highlights"]');
  await click(o, '.kp-folder-new');
  await enter(o, 'Kindle');
  await click(o, '.kp-folder-picker form button');
  await o.expect('already exists');
  await click(o, '.kp-folder-actions button');
  await click(o, '.kp-folder-row[data-path="lit/Highlights/Kindle"]');
  await click(o, '.kp-folder-new');
  await enter(o, '2026');
  await o.screenshot('new-folder');
  await click(o, '.kp-folder-picker form button');
  await o.expect('No subfolders');
  await click(o, '.kp-folder-actions button:nth-child(2)');
  assert.equal(
    await o.evaluate("return document.querySelector('.destination strong').title"),
    'lit/Highlights/Kindle'
  );
  await click(o, '.destination');
  await click(o, '.kp-folder-row[data-path="lit/Highlights/Kindle/2026"]');
  await click(o, '.kp-folder-actions .mod-cta');
  await o.expect('lit / Highlights / Kindle / 2026');
  await o.closeModals();
  await o.command('kindle-sync');
  await o.expect('lit / Highlights / Kindle / 2026');
  const file = path.join(o.vault, 'My Clippings.txt');
  const read = () =>
    o.evaluate(
      'const files=app.vault.getMarkdownFiles(); return {count:files.length,path:files[0].path,text:await app.vault.read(files[0])};'
    );
  fs.writeFileSync(
    file,
    entry('100', 'Final passage') +
      entry('20', 'Middle passage') +
      entry('60', 'Personal memo', 'Note')
  );
  await o.importClippings(file);
  await o.expect('Sync complete');
  const first = await read();
  assert.equal(first.count, 1);
  assert(first.path.startsWith(folder + '/'));
  assert(first.text.indexOf('Middle passage') < first.text.indexOf('Personal memo'));
  assert(first.text.indexOf('Personal memo') < first.text.indexOf('Final passage'));
  assert(!first.text.includes(']()'));
  console.log('four-level folder, sorted highlights and standalone note');

  // Simulate an Amazon-linked note before a partial device export.
  await o.evaluate(
    "const f=app.vault.getMarkdownFiles()[0]; await app.vault.modify(f,(await app.vault.read(f)).replace('---','---\\nkindle-asin: TESTBOOK\\nowner: keep')+'\\nMy own paragraph\\n')"
  );
  await o.until(
    'the linked note to be indexed',
    () =>
      o.evaluate(
        "return app.metadataCache.getFileCache(app.vault.getMarkdownFiles()[0])?.frontmatter?.['kindle-asin']==='TESTBOOK'"
      ),
    5
  );
  const partial =
    entry('40-42', 'Another passage') +
    'Damaged title\nMissing metadata\n==========\n' +
    entry('2', 'Opening passage');
  fs.writeFileSync(file, partial);
  await o.importClippings(file);
  await o.expect('Sync finished with errors');
  await o.expect('Skipped 1 unreadable My Clippings entry starting at line 6.');
  await o.expect('2 highlights added');
  await o.screenshot('partial-import');
  const next = await read();
  assert.equal(next.path, first.path);
  assert.equal(next.count, 1);
  const order = [
    'Opening passage',
    'Middle passage',
    'Another passage',
    'Personal memo',
    'Final passage',
  ].map((s) => next.text.indexOf(s));
  assert(order.every((n, i) => n >= 0 && (i === 0 || n > order[i - 1])));
  assert(next.text.includes('owner: keep') && next.text.includes('My own paragraph'));
  assert(next.text.includes('kindle-highlightsCount: 5'));
  for (const location of [2, 40])
    assert(
      next.text.includes('kindle://book?action=open&asin=TESTBOOK&location=' + location + ')')
    );
  console.log(
    'valid neighbours, distinct links, saved annotation count, user edits and position verified'
  );
  fs.writeFileSync(file, entry('40-42', 'Another passage') + entry('2', 'Opening passage'));
  await o.importClippings(file);
  await o.expect('Sync complete');
  await o.expect('0 added');
  assert.deepEqual(await read(), next);
  await o.closeModals();
  await o.openNote(next.path);
  await o.expect('Opening passage');
  await o.evaluate(
    "const leaf=app.workspace.getMostRecentLeaf(); const state=leaf.getViewState(); state.state.mode='preview'; await leaf.setViewState(state)"
  );
  await o.until(
    'two Kindle links in reading mode',
    () =>
      o.evaluate(
        'return document.querySelectorAll(\'.markdown-preview-view a[href^="kindle://"]\').length===2'
      ),
    5
  );
  await o.evaluate(
    "document.querySelector('.markdown-preview-view h2:last-of-type')?.scrollIntoView()"
  );
  await o.screenshot('ordered-clippings');
  // Intercept links inside this disposable app. No Kindle installation is needed.
  const window = await o.window((w) => w.url.startsWith('app://obsidian.md'));
  try {
    await o.evaluate(`
      const shell = require('electron').shell;
      const original = { open: window.open, external: shell.openExternal };
      window.testLinks = [];
      window.open = (link) => { window.testLinks.push(link); };
      shell.openExternal = async (link) => { window.testLinks.push(link); };
      window.restoreLinks = () => {
        window.open = original.open;
        shell.openExternal = original.external;
        delete window.testLinks;
        delete window.restoreLinks;
      };
    `);
    const expected = [];
    for (const location of [2, 40, 2]) {
      await window.click('.markdown-preview-view a[href$="location=' + location + '"]');
      expected.push('kindle://book?action=open&asin=TESTBOOK&location=' + location);
      await o.until(
        'Kindle link handoff',
        async () => (await o.evaluate('return window.testLinks.length')) >= expected.length,
        5
      );
      assert.deepEqual(await o.evaluate('return window.testLinks'), expected);
    }
    console.log('Obsidian handed off location links 2, 40, 2 in order');
  } finally {
    window.close();
    await o.evaluate('window.restoreLinks?.()');
  }
  console.log('repeat import left the note byte-identical');
}
