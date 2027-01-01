// Run with node scripts/obsidian/run.mjs out scripts/obsidian/remember-clippings.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

let settingsFile;
export function prepare(plugin) {
  settingsFile = path.join(plugin, 'data.json');
  fs.writeFileSync(
    settingsFile,
    JSON.stringify({ rememberClippings: true, lastSyncMode: 'my-clippings', appearance: {} })
  );
}

export default async function (o) {
  // Use a real FileSystemFileHandle in disposable browser storage. Only the
  // picker is stubbed. No host filesystem permissions or user gestures needed.
  await o.evaluate(`
    const dir = await navigator.storage.getDirectory();
    const file = await dir.getFileHandle('sample.txt', { create: true });
    const stream = await file.createWritable();
    await stream.write(${JSON.stringify(
      fs.readFileSync('scripts/obsidian/clippings.txt', 'utf8')
    )});
    await stream.close();
    window.picks = 0;
    window.showOpenFilePicker = async () => {
      if (++window.picks > 1) throw new DOMException('Cancelled', 'AbortError');
      return [file];
    };
  `);
  const open = async (label) => {
    await o.command('kindle-sync');
    await o.expect(label);
  };
  const start = () => o.evaluate("document.querySelector('.modal .mod-cta.sync').click()");
  const key = () =>
    o.evaluate("return app.loadLocalStorage('obsidian-kindle-plugin:clippingsHandle')");
  await open('Choose My Clippings.txt');
  await start();
  await o.expect('Sync complete');
  await o.closeModals();
  assert.ok(await key());
  assert.doesNotMatch(
    fs.readFileSync(settingsFile, 'utf8'),
    /sample\.txt|clippingsFile|clippingsPath/
  );

  await o.evaluate(`
    await app.plugins.disablePlugin('obsidian-kindle-plugin');
    await app.plugins.enablePlugin('obsidian-kindle-plugin');
  `);
  await open('Import My Clippings.txt');
  await start();
  await o.expect('Sync complete');
  await o.closeModals();
  assert.equal(await o.evaluate('return window.picks'), 1);

  await o.evaluate("await (await navigator.storage.getDirectory()).removeEntry('sample.txt')");
  await open('Import My Clippings.txt');
  await start();
  await o.until(
    'missing file reopens picker',
    () => o.evaluate('return window.picks === 2'),
    5
  );
  await o.expect('Import My Clippings.txt');
  await o.closeModals();

  await o.openSettings();
  const settings = await o.settingsWindow();
  try {
    await o.settingsPage(settings, 'Sync');
    await settings.evaluate(`
      const forget = [...document.querySelectorAll('button')].find(b => b.textContent === 'Forget file');
      forget.scrollIntoView();
    `);
    await settings.screenshot('saved-file');
    await settings.evaluate(
      `[...document.querySelectorAll('button')].find(b => b.textContent === 'Forget file').click()`
    );
  } finally {
    settings.close();
    await o.closeSettings();
  }
  await o.until('forget file', async () => !(await key()), 5);
  await open('Choose My Clippings.txt');
  console.log(
    'Verified saved file, plugin reload, unavailable file, cancellation and forgetting'
  );
}
