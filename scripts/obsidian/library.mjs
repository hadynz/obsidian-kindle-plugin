// Run with node scripts/obsidian/run.mjs out scripts/obsidian/library.mjs
// Repeat with LIBRARY_CASE=upgrade or LIBRARY_CASE=disabled.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const upgrade = process.env.LIBRARY_CASE === 'upgrade';
const disabled = process.env.LIBRARY_CASE === 'disabled';
const library = (upgrade ? 'books/' : '') + 'Kindle Library.base';

export function prepare(plugin) {
  if (upgrade) {
    fs.writeFileSync(
      path.join(plugin, 'data.json'),
      JSON.stringify({ highlightsFolder: 'books' })
    );
  }
}

export default async function (o) {
  const exists = () => fs.existsSync(path.join(o.vault, library));
  const sync = async (file) => {
    await o.command('kindle-sync');
    await o.importClippings(file);
    await o.expect('Sync complete');
    await o.closeModals();
  };
  const supported = await o.evaluate("return !!app.internalPlugins.getPluginById('bases')");
  if (disabled) await o.evaluate("await app.internalPlugins.getPluginById('bases').disable()");
  assert.equal(exists(), false);
  await sync();
  assert.equal(exists(), supported && !disabled && !upgrade);
  await o.openSettings();
  const settings = await o.settingsWindow();
  await o.settingsPage(settings, 'Library');
  await settings.screenshot('library-settings');
  const text = await settings.evaluate('return document.body.innerText');
  if (!supported || disabled) {
    if (disabled) assert.match(text, /Enable Bases/);
    assert.doesNotMatch(text, /Create library|Open library/);
    await settings.close();
    await o.closeSettings();
    return;
  }
  const label = upgrade ? 'Create library' : 'Open library';
  assert.ok(text.includes(label));
  await settings.evaluate(
    `[...document.querySelectorAll('button')].find(b=>b.innerText===${JSON.stringify(
      label
    )}).click()`
  );
  await o.until('library created', exists, 5);
  await settings.close();
  await o.closeSettings();
  await o.expect('All books');
  await o.expect('The Test Book');
  const view = async (name) => {
    await o.evaluate(
      `const v=app.workspace.activeLeaf.view;await v.setState({...v.getState(),viewName:${JSON.stringify(
        name
      )}}, {history:false})`
    );
    await o.sleep(600);
    const content = await o.evaluate(
      "return document.querySelector('.workspace-leaf.mod-active .view-content').innerText"
    );
    assert.ok(content.startsWith(name), content);
    return content;
  };
  assert.match(await view('Bookshelf'), /2 results/);
  await o.evaluate(`await app.vault.create('Archive/Other.md','Unrelated');
    await app.vault.create('Archive/Older.md','---\\nkindle-sync:\\n  title: Old Book\\n  author: Ada Example\\n  highlightsCount: 13\\n  lastAnnotatedDate: 2025-05-22\\n---\\n');
    await app.vault.create('Archive/Newer.md','---\\nkindle-asin: A111111111\\nkindle-title: New Book\\nkindle-author: Bob Sample\\nkindle-highlightsCount: 3\\nkindle-lastAnnotatedDate: 2026-06-01\\n---\\n');`);
  await o.expect('4 results');
  assert.match(await view('All books'), /4 results/);
  await o.screenshot('all-books');
  assert.match(await view('Recently highlighted'), /2 results[\s\S]*New Book[\s\S]*Old Book/);
  assert.match(
    await view('Most highlighted'),
    /Old Book[\s\S]*New Book[\s\S]*The Test Book[\s\S]*Another Book/
  );
  await o.screenshot('most-highlighted');
  await o.evaluate(`await app.vault.create('Archive/Fantasy.md','---\\nkindle-asin: A111111112\\nkindle-title: The Way of Kings\\nkindle-author: Brandon Sanderson\\nkindle-rating: 4.8\\nkindle-publicationYear: 2010\\nkindle-genres: ["[[Fantasy]]", "[[Adventure]]"]\\n---\\n');
    await app.vault.create('Archive/History.md','---\\nkindle-asin: A111111113\\nkindle-title: Midnight in Cairo\\nkindle-author: Raphael Cormack\\nkindle-rating: 4.5\\nkindle-publicationYear: 2021\\ntags: [books/history, reading]\\n---\\n');
    await app.vault.create('Archive/Business.md','---\\nkindle-asin: A111111114\\nkindle-title: Getting Things Done\\nkindle-author: David Allen\\nkindle-genres: [Business, Productivity]\\n---\\n');`);
  await o.expect('7 results');
  assert.match(await view('By author'), /Ada Example/);
  const genres = await view('By genre');
  await o.screenshot('by-genre');
  for (const genre of ['Fantasy', 'Adventure', 'books/history', 'Business', 'Productivity'])
    assert.ok(genres.includes(genre), genres);
  assert.doesNotMatch(genres, /reading|Old Book|New Book/);
  assert.match(await view('Highest rated'), /The Way of Kings[\s\S]*Midnight in Cairo/);
  await o.screenshot('highest-rated');
  assert.match(await view('Recently published'), /Midnight in Cairo[\s\S]*The Way of Kings/);
  await view('All books');
  await o.evaluate(
    `await app.fileManager.renameFile(app.vault.getFileByPath(${JSON.stringify(
      library
    )}), 'My library.base')`
  );
  const extra = path.join(o.vault, 'extra.txt');
  fs.writeFileSync(
    extra,
    fs
      .readFileSync('scripts/obsidian/clippings.txt', 'utf8')
      .replaceAll('The Test Book', 'Extra Book')
  );
  await sync(extra);
  await o.expect('8 results');
  assert.equal(exists(), false);
}
