// Run with node scripts/obsidian/run.mjs out scripts/obsidian/migration.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

let backups;
export function prepare(plugin) {
  fs.writeFileSync(
    path.join(plugin, 'data.json'),
    JSON.stringify({ includeBlockIds: true, appearance: {} })
  );
  backups = path.join(plugin, 'migration-backups');
}

export default async function (o) {
  const clippings = path.join(o.vault, 'My Clippings.txt');
  const entry = (book, location, text) =>
    [
      book + ' (Ada Example)',
      '- Your Highlight on Location ' +
        location +
        ' | Added on Monday, January 2, 2023 1:00:00 PM',
      '',
      text,
      '==========',
      '',
    ].join('\n');
  const sync = async (rows) => {
    await o.command('kindle-sync');
    fs.writeFileSync(clippings, rows);
    await o.importClippings(clippings);
    await o.expect('Sync complete');
    await o.closeModals();
  };
  const read = (name) =>
    o.evaluate(
      `const f=app.vault.getMarkdownFiles().find(f=>f.basename.includes(${JSON.stringify(
        name
      )})); return await app.vault.read(f)`
    );
  const rows =
    entry('Quiet Mornings', '14', 'The library was empty when the sun came up.') +
    entry('Quiet Mornings', '48', 'We stayed until noon.') +
    entry('Winter Letters', '52', 'The reply arrived in spring.') +
    entry('The Long Walk', '67', 'We took the old road home.');
  await sync(rows);
  const before = await read('Quiet Mornings');
  const linked = await read('Winter Letters');
  // Exercise the original numeric IDs and template alongside current notes.
  const walk = (await read('The Long Walk')).replace(
    / Loc\. 67 (\^ref-\d+)-l67-[a-f0-9]+/,
    ' — location: 67 $1'
  );
  assert.match(walk, / — location: 67 \^ref-\d+\s/);
  await o.evaluate(`const f=app.vault.getMarkdownFiles().find(f=>f.basename.includes('The Long Walk'));
    await app.vault.modify(f, ${JSON.stringify(walk)});`);
  assert.match(before, /\^ref-/);
  await o.evaluate(`const f=app.vault.getMarkdownFiles().find(f=>f.basename.includes('Winter Letters'));
      await app.vault.create('Journal.md', '![['+f.basename+'#${
        linked.match(/\^ref-[a-z0-9-]+/)[0]
      }]]');`);
  await o.sleep(550);
  await o.openSettings();
  const settings = await o.settingsWindow();
  try {
    await o.settingsPage(settings, 'Notes and highlights');
    await settings.evaluate(
      `const b=[...document.querySelectorAll('button')].find(b=>b.textContent==='Review notes'); b.scrollIntoView();`
    );
    await settings.screenshot('settings');
    await settings.evaluate(
      `[...document.querySelectorAll('button')].find(b=>b.textContent==='Review notes').click()`
    );
    await o.until(
      'migration preview',
      () =>
        settings.evaluate(
          "return !!document.querySelector('.ks-migration .modal-button-container')"
        ),
      8
    );
    await settings.screenshot('review');
    assert.match(
      await settings.evaluate("return document.querySelector('.ks-migration').innerText"),
      /2 notes ready/
    );
    assert(!fs.existsSync(backups));
    await settings.evaluate(
      `[...document.querySelectorAll('.ks-migration button')].find(b=>b.textContent==='Close').click()`
    );
  } finally {
    settings.close();
    await o.closeSettings();
  }
  const click = (label) =>
    o.evaluate(
      `const b=[...document.querySelectorAll('.ks-migration button')].find(b=>b.textContent===${JSON.stringify(
        label
      )}); if(!b || b.disabled)throw Error('Button unavailable: '+document.querySelector('.ks-migration').innerText); b.click()`
    );
  const review = async () => {
    await o.command('kindle-migrate-block-ids');
    await o.expect('Review backups');
  };
  await review();
  await o.expect('A vault link uses');
  await click('Select none');
  await click('Select all');
  await o.evaluate("document.querySelector('.ks-migration summary').click()");
  await o.screenshot('preview');
  await o.evaluate("document.body.classList.replace('theme-light','theme-dark')");
  await o.screenshot('preview-dark');
  await o.evaluate("document.body.classList.replace('theme-dark','theme-light')");
  await click('Convert 2 notes');
  await o.expect('2 notes converted');
  assert.equal(fs.readdirSync(backups).length, 2);
  assert.equal(await read('Winter Letters'), linked);
  const converted = await read('Quiet Mornings');
  assert.equal(
    converted.replace(/^kindle-tracking: local-[a-f0-9]+\n/m, ''),
    before.replace(/ \^ref-[a-z0-9-]+/g, '')
  );
  const convertedWalk = await read('The Long Walk');
  assert(!convertedWalk.includes('^ref-'));
  await o.closeModals();
  await sync(rows);
  assert.equal(await read('The Long Walk'), convertedWalk);
  assert.equal(await read('Quiet Mornings'), converted);
  const updated = rows + entry('Quiet Mornings', '2', 'Earlier in the book.');
  await sync(updated);
  const amended = await read('Quiet Mornings');
  assert(!amended.includes('^ref-'));
  assert.match(amended, /Earlier in the book\.[\s\S]+The library was empty[\s\S]+We stayed/);
  await sync(updated);
  assert.equal(await read('Quiet Mornings'), amended);
  await review();
  await click('Review backups');
  await o.expect('Restore 1 note');
  await o.screenshot('restore');
  await click('Restore 1 note');
  await o.expect('1 note restored');
  assert.equal(await read('Quiet Mornings'), amended);
  assert.equal(await read('The Long Walk'), walk);
  await o.closeModals();
  console.log(
    'Settings, preview, linked note, backup, repeated sync, reading order and protected restore passed'
  );
}
