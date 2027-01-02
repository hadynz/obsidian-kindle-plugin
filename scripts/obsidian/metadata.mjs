// Run with node scripts/obsidian/run.mjs out scripts/obsidian/metadata.mjs.
// Exercise the real queue, settings, file writes and status bar with a local catalogue.
import assert from 'node:assert/strict';

export default async function (o) {
  const plugin = "app.plugins.plugins['obsidian-kindle-plugin']";
  const click = (label) =>
    o.evaluate(
      `const button=[...document.querySelectorAll('.modal button')].find(b=>b.innerText.trim()===${JSON.stringify(
        label
      )});if(!button)throw Error(document.querySelector('.modal')?.innerText);button.click()`
    );
  await o.evaluate(`const catalogue=${plugin}.syncManager.catalogue;
  catalogue.providers=[{id:'apple',interval:0,find:async book=>{
    if(book.title==='Another Book')return;
    await new Promise(resolve=>window.releaseLookup=resolve);
    return {genres:['Fantasy','Adventure'],rating:4.8,publicationYear:2010};
  }}];`);
  await o.openSettings();
  const win = await o.settingsWindow();
  try {
    await o.settingsPage(win, 'Book metadata');
    await win.screenshot('providers');
    assert.deepEqual(
      await win.evaluate(
        `return ['appleBooks','metadata'].map(key=>document.querySelector('[data-key="'+key+'"] .checkbox-container')?.classList.contains('is-enabled'))`
      ),
      [true, false]
    );
    await win.click('.ks-tools button:first-child');
    await o.until(
      'sample genres',
      () =>
        win.evaluate(
          "return !!document.querySelector('.ks-properties')?.innerText.includes('Fantasy')"
        ),
      5
    );
    await win.screenshot('preview');
    await win.evaluate(
      `const formats=document.querySelector('[aria-label="Save genres as"]');formats.value='links';formats.dispatchEvent(new Event('change',{bubbles:true}))`
    );
    await o.until(
      'genre links',
      () =>
        win.evaluate(
          "return document.querySelector('.ks-properties')?.innerText.includes('[[Fantasy]]')"
        ),
      5
    );
  } finally {
    win.close();
    await o.closeSettings();
  }
  await o.command('kindle-sync');
  await o.expect('Apple Books');
  await o.screenshot('disclosure');
  await o.importClippings();
  await o.expect('Continue in background');
  await o.screenshot('results');
  await click('Continue in background');
  await o.expect('Kindle: Metadata');
  await o.screenshot('background');
  await o.evaluate(`${plugin}.statusBarEl.click()`);
  await o.expect('View activity');
  await click('Pause');
  await click('View activity');
  await o.expect('Metadata sync paused');
  await o.screenshot('activity');
  await click('Metadata settings');
  await o.expect('Preview properties');
  await o.screenshot('quick-settings');
  await click('Done');
  await o.evaluate('window.releaseLookup();window.releaseLookup=undefined');
  await click('Resume');
  await o.until('resumed', () => o.evaluate('return !!window.releaseLookup'), 5);
  await o.evaluate('window.releaseLookup()');
  await o.expect('Metadata sync complete');
  await o.screenshot('complete');
  assert.equal(await o.evaluate(`return ${plugin}.statusBarEl.textContent`), '');
  const notes = await o.evaluate(
    'return Promise.all(app.vault.getMarkdownFiles().map(f=>app.vault.read(f)))'
  );
  assert.equal(notes.filter((t) => t.includes('[[Fantasy]]')).length, 1);
  assert.equal(notes.filter((t) => t.includes('kindle-rating: 4.8')).length, 1);
  assert(notes.some((t) => t.includes('The second highlight.')));
  console.log(
    'Verified fresh defaults, preview, disclosure, background status, pause, resume, metadata links and untouched highlights.'
  );
}
