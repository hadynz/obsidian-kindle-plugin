// Run with node scripts/obsidian/run.mjs out scripts/obsidian/matches.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const clip = (title, author, location, passage) =>
  [
    title + ' (' + author + ')',
    '- Your Highlight on Location ' +
      location +
      ' | Added on Monday, January 2, 2023 1:00:00 PM',
    '',
    passage,
    '==========',
    '',
  ].join('\n');

export default async function (o) {
  const source = path.join(o.vault, 'My Clippings.txt');
  const sync = async (text, expected = 'Sync complete') => {
    await o.command('kindle-sync');
    fs.writeFileSync(source, text);
    await o.importClippings(source);
    await o.expect(expected);
  };
  const contents = () =>
    o.evaluate(`const files=app.vault.getMarkdownFiles();
    return Object.fromEntries(await Promise.all(files.map(async f=>[f.basename,await app.vault.read(f)])));`);

  // Stand in for an Amazon note. The fixture never connects to Amazon.
  await o.evaluate(
    `const f=await app.vault.create('Library copy.md', '---\\nkindle-title: "Quiet Places: Field Notes"\\nkindle-author: Ada Example\\nkindle-asin: SAMPLE\\nkindle-bookId: 12\\n---\\nMy edits ^ref-12\\n');`
  );
  await o.until(
    'Amazon note indexed',
    () =>
      o.evaluate(
        `return !!app.metadataCache.getFileCache(app.vault.getFileByPath('Library copy.md'))?.frontmatter`
      ),
    5
  );
  const initial = await contents();
  const ada = clip('Home', 'Ada Example', '3', 'First writer.');
  const sam = clip('Home', 'Sam Reader', '3', 'Second writer.');
  const possible = clip('Quiet Places', 'Example, Ada', '14', 'A new sentence.');
  await sync(possible + ada + sam, 'Review matches');
  await o.screenshot('held-for-review');
  const saved = await contents();
  assert.equal(Object.keys(saved).length, 3);
  assert.equal(saved['Library copy'], initial['Library copy']);
  const one = Object.keys(saved).find((name) => name.includes('Ada Example'));
  const two = Object.keys(saved).find((name) => name.includes('Sam Reader'));
  assert(saved[one].includes('First writer.') && !saved[one].includes('Second writer.'));
  assert(saved[two].includes('Second writer.') && !saved[two].includes('First writer.'));
  await o.closeModals();
  await sync(sam + ada);
  await o.expect('0 added');
  assert.deepEqual(await contents(), saved);
  await o.closeModals();
  await sync(clip('Home', 'Sam Reader', '5', 'Only for Sam.'));
  const partial = await contents();
  assert.equal(partial[one], saved[one]);
  assert(partial[two].includes('Only for Sam.'));
  assert.equal(Object.keys(partial).length, 3);
  await o.screenshot('partial-device');
  const click = (text) =>
    o.evaluate(
      `const el=[...document.querySelectorAll('.modal button,.modal label.option')].find(b=>b.textContent.trim().startsWith(${JSON.stringify(
        text
      )})&&b.offsetWidth); if(!el||el.disabled)throw Error('Missing '+${JSON.stringify(
        text
      )}+document.querySelector('.modal').innerText); el.click()`
    );
  await click('Review later');
  await o.closeModals();
  await o.command('kindle-sync');
  await click('Review matches');
  await o.expect('0 matching · 1 new');
  await click('Use existing note');
  await o.screenshot('compare');
  await click('Review choices');
  await o.expect('1 highlight to add');
  await click('Edit');
  await o.expect('0 matching · 1 new');
  await click('Review choices');
  await o.screenshot('confirm');
  assert.deepEqual(await contents(), partial);
  await click('Apply choices');
  await o.expect('Manage book matches');
  await o.screenshot('applied');
  const stored = () =>
    o.evaluate("return await app.plugins.plugins['obsidian-kindle-plugin'].loadData()");
  await o.until('saved on disk', async () => (await stored())?.bookMatches?.length === 1, 5);
  const prefs = await stored();
  assert.equal(prefs.bookMatches[0].path, 'Library copy.md');
  assert(!JSON.stringify(prefs).includes('A new sentence.'));
  const linked = await contents();
  assert.equal(Object.keys(linked).length, 3);
  assert(linked['Library copy'].includes('My edits ^ref-12'));
  assert(linked['Library copy'].includes('A new sentence.'));
  await o.closeModals();
  await sync(possible);
  await o.expect('0 added');
  assert.deepEqual(await contents(), linked);
  await o.closeModals();
  await o.openSettings();
  const settings = await o.settingsWindow();
  try {
    await o.settingsPage(settings, 'Library');
    await settings.evaluate(
      "const el=[...document.querySelectorAll('button')].find(b=>b.textContent==='Manage'); el.scrollIntoView(); el.click()"
    );
    await o.until(
      'saved choice',
      () => settings.evaluate("return document.body.innerText.includes('Forget')"),
      5
    );
    await settings.screenshot('saved');
    await settings.evaluate(
      "[...document.querySelectorAll('button')].find(b=>b.textContent==='Forget').click()"
    );
    assert(
      await settings.evaluate("return document.body.innerText.includes('No saved matches.')")
    );
    await settings.evaluate(
      "[...document.querySelectorAll('button')].find(b=>b.textContent==='Done').click()"
    );
  } finally {
    settings.close();
    await o.closeSettings();
  }
  await o.until(
    'forgotten on disk',
    async () => (await stored())?.bookMatches?.length === 0,
    5
  );
  await sync(possible, 'Review matches');
  await click('Review matches');
  await o.expect('1 matching · 0 new');
  await o.evaluate("document.body.classList.replace('theme-light','theme-dark')");
  await o.screenshot('dark');
  await click('Skip for now');
  await click('Finish');
  assert.deepEqual(await contents(), linked);
  await click('Review matches');
  await o.expect('1 matching · 0 new');
  await click('Keep separate');
  await click('Review choices');
  await click('Apply choices');
  await o.expect('Manage book matches');
  const separate = await contents();
  assert.equal(Object.keys(separate).length, 4);
  assert.equal(separate['Library copy'], linked['Library copy']);
  await o.closeModals();
  await sync(possible);
  await o.expect('0 added');
  assert.deepEqual(await contents(), separate);
  console.log(
    'Review later, preview, edit, link, repeat, settings, forget, skip and keep separate passed'
  );

  // A mixed batch can skip one book and link the other only once.
  await o.closeModals();
  await o.evaluate(`
    for (const title of ['Ferry','Hills']) {
      await app.vault.create(title+'.md', '---\\nkindle-title: "'+title+': A Journey"\\nkindle-author: Ada Example\\nkindle-asin: '+title+'\\nkindle-bookId: 15\\n---\\nOld text ^ref-15\\n');
    }
  `);
  const batch =
    clip('Ferry', 'Ada Example', '51', 'Fresh line.') +
    clip('Hills', 'Ada Example', '52', 'Fresh line.');
  await sync(batch, '2 possible book matches');
  await click('Review matches');
  await o.expect('0 matching · 1 new');
  await click('Skip for now');
  await o.expect('2 of 2');
  await o.expect('0 matching · 1 new');
  await click('Use existing note');
  await o.evaluate("document.querySelector('.book-review .remember input').click()");
  await click('Review choices');
  await o.expect('1 skipped');
  await o.expect('Once');
  await o.screenshot('batch');
  await click('Apply choices');
  await o.expect('Manage book matches');
  const mixed = await contents();
  assert.equal(
    [mixed.Ferry, mixed.Hills].filter((text) => text.includes('Fresh line.')).length,
    1
  );
  await click('Done');
  await o.expect('Review matches (1)');
  await o.closeModals();
  await sync(batch, '2 possible book matches');
  assert.deepEqual(await contents(), mixed);
  console.log(
    'Skipped and one-time choices reviewed together, no unexpected writes on repeat.'
  );
  console.log(
    'Possible duplicate left untouched, unrelated books imported, same-title authors separate across repeated and partial imports.'
  );
}
