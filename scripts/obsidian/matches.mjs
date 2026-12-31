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
  await sync(possible + ada + sam, 'Possible duplicate');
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
  console.log(
    'Possible duplicate left untouched, unrelated books imported, same-title authors separate across repeated and partial imports.'
  );
}
