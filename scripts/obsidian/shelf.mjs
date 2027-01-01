// Run with node scripts/obsidian/run.mjs out scripts/obsidian/shelf.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

export default async function (o) {
  const click = (selector) =>
    o.evaluate('document.querySelector(' + JSON.stringify(selector) + ').click()');
  const selectFolder = async (folder) => {
    await click('.kp-shelf-modal .destination');
    await click('.kp-folder-crumb[data-path="/"]');
    if (folder !== '/') {
      for (const key of ['Reading', folder])
        await click('.kp-folder-row[data-path="' + key + '"]');
    }
    await click('.kp-folder-actions .mod-cta');
  };
  await o.evaluate("await app.vault.createFolder('Reading/Kindle')");
  await o.command('kindle-sync');
  await o.expect('Import highlights');
  // Inset focus rings follow each row's corners inside the group's border.
  for (const [selector, top] of [
    ['select', true],
    ['.destination', false],
  ]) {
    const [radius, corners] = await o.evaluate(`
      const group = document.querySelector('.kp-shelf-modal .choices');
      const field = group.querySelector('${selector}');
      field.focus();
      const outer = getComputedStyle(group);
      const row = getComputedStyle(field.closest('.row'));
      return [parseFloat(outer.borderTopLeftRadius) - parseFloat(outer.borderTopWidth),
        [row.borderTopLeftRadius, row.borderTopRightRadius, row.borderBottomLeftRadius, row.borderBottomRightRadius].map(parseFloat)];
    `);
    assert(radius > 0);
    assert.deepEqual(corners, top ? [radius, radius, 0, 0] : [0, 0, radius, radius]);
  }
  await selectFolder('Reading/Kindle');
  await o.evaluate(
    "const source=document.querySelector('.modal select'); source.value='my-clippings'; source.dispatchEvent(new Event('change'))"
  );
  await o.expect('Choose My Clippings.txt');
  const file = path.join(o.vault, 'My Clippings.txt');
  const titles = [
    'Forms of Light',
    'Blue Distance',
    'Fieldwork',
    'The Art of Noticing',
    'A Quiet Orbit',
  ];
  fs.writeFileSync(
    file,
    titles
      .map((title, i) =>
        Array.from({ length: 3 + i }, (_, n) =>
          [
            title + ' (Ada Example)',
            '- Your Highlight on Location ' +
              (n + 1) +
              ' | Added on Monday, January 2, 2023 1:00:00 PM',
            '',
            'Example passage ' + n,
            '==========',
            '',
          ].join('\n')
        ).join('')
      )
      .join('')
  );
  await o.importClippings(file);
  await o.expect('25 highlights added');
  await o.screenshot('shelf-results');
  await click('.modal .actions button.mod-cta');
  await o.expect('5 books · 25 highlights');
  await o.expect('Choose My Clippings.txt');
  await o.evaluate(
    "const source=document.querySelector('.modal select'); source.value='amazon'; source.dispatchEvent(new Event('change')); source.blur()"
  );
  await o.expect('Sync highlights');
  await o.expect('Last synced');
  await o.screenshot('shelf');
  await o.evaluate("document.body.classList.replace('theme-light','theme-dark')");
  await o.screenshot('shelf-dark');
  await selectFolder('/');
  await o.expect('Bring your highlights into Obsidian', 1);
  await selectFolder('Reading/Kindle');
  await o.expect('5 books · 25 highlights', 1);
  await click('.modal .promo a');
  await o.until(
    'Re:read landing page sent to the browser',
    () => o.sentToBrowser().includes('https://hady.geek.nz/reread/?utm_source=obsidian'),
    5
  );
  await click('.modal .promo button');
  await o.closeModals();
  await o.command('kindle-sync');
  await o.expect('5 books · 25 highlights');
  assert.equal(await o.evaluate("return !!document.querySelector('.modal .promo')"), false);
  await o.closeModals();
  await o.openSettings();
  const settings = await o.settingsWindow();
  try {
    await o.until(
      'Settings still links to re:read after Shelf dismissal',
      () =>
        settings.evaluate(
          "return document.querySelector('a.ks-companion')?.href === 'https://hady.geek.nz/reread/?utm_source=obsidian'"
        ),
      5
    );
    console.log('Settings kept the re:read link after Shelf dismissal');
  } finally {
    settings.close();
    await o.closeSettings();
  }
  await o.evaluate(
    "await app.vault.rename(app.vault.getAbstractFileByPath('Reading/Kindle'), 'Reading/Other')"
  );
  await o.command('kindle-sync');
  await o.expect('This folder is missing');
  assert(await o.evaluate("return document.querySelector('.modal .sync').disabled"));
  await selectFolder('Reading/Other');
  await o.expect('5 books · 25 highlights');
  console.log(
    'Shelf refreshed after folder changes, preserved dismissal and recovered from a moved destination'
  );
  // A theme may limit the modal width independently of the main window.
  await o.evaluate(`const style = document.createElement('style');
    style.textContent = '.modal.kp-shelf-modal,.modal.kp-folder-picker{width:320px !important}';
    document.head.append(style);
    await app.vault.createFolder('Reading/Other/Books imported in January 2027')`);
  await click('.destination');
  await o.evaluate(`const search = document.querySelector('.kp-folder-picker input');
    search.value='January';search.dispatchEvent(new Event('input'))`);
  await o.evaluate(
    "document.querySelector('.kp-folder-picker input').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown'}))"
  );
  assert.equal(
    await o.evaluate('return document.activeElement.dataset.path'),
    'Reading/Other/Books imported in January 2027'
  );
  await o.evaluate('document.activeElement.click()');
  await o.screenshot('narrow-browser');
  await click('.kp-folder-actions .mod-cta');
  await o.expect('Books imported in January');
  await o.screenshot('narrow-shelf');
  assert(
    await o.evaluate(
      "const e = document.querySelector('.kp-shelf-modal .modal-content');return e.scrollWidth <= e.clientWidth"
    )
  );
  console.log('320px dialog, long paths and keyboard selection passed');
}
