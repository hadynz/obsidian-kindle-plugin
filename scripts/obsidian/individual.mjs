// Run with node scripts/obsidian/run.mjs out scripts/obsidian/individual.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

export function prepare(plugin) {
  fs.writeFileSync(
    path.join(plugin, 'data.json'),
    JSON.stringify({
      appearance: {},
      highlightsFolder: 'books',
      includeBlockIds: false,
      createLibraryOnFirstBook: true,
    })
  );
}

export default async function (o) {
  const entry = (book, loc, text) =>
    [
      book + ' (Ada Vale)',
      '- Your Highlight on Location ' + loc + ' | Added on Monday, January 2, 2023 1:00:00 PM',
      '',
      text,
      '==========',
      '',
    ].join('\n');
  const sync = async (rows) => {
    const source = path.join(o.vault, 'My Clippings.txt');
    fs.writeFileSync(source, rows);
    await o.command('kindle-sync');
    await o.importClippings(source);
    await o.expect('Sync complete');
    await o.closeModals();
    await o.sleep(420);
  };
  const toggle = async (show) => {
    await o.openSettings();
    const s = await o.settingsWindow();
    try {
      await o.settingsPage(s, 'Notes and highlights');
      await s.click('[data-key="individualHighlights"] .checkbox-container');
      await o.sleep(300);
      if (show) {
        assert.match(
          await s.evaluate('return document.body.innerText'),
          /Highlight filenames/
        );
        await s.screenshot('layout');
        await s.evaluate(
          "[...document.querySelectorAll('.ks-tools button')].find(b=>b.textContent==='Preview').click()"
        );
        await o.sleep(350);
        await s.screenshot('preview');
      }
    } finally {
      s.close();
      await o.closeSettings();
    }
  };
  const open = async (p) => {
    await o.openNote(p);
    await o.evaluate(
      "const v=app.workspace.activeLeaf.view;await v.setState({...v.getState(),mode:'preview'}, {history:false})"
    );
    await o.sleep(850);
  };
  const base = async () => {
    // Bases renders rows as they enter the viewport. Scroll past the book properties.
    await o.evaluate(
      "document.querySelector('.markdown-preview-view .bases-embed')?.scrollIntoView({block:'center'})"
    );
    await o.sleep(350);
    return o.evaluate(
      "return document.querySelector('.markdown-preview-view .bases-embed')?.innerText"
    );
  };
  const read = (p) => fs.readFileSync(path.join(o.vault, p), 'utf8');
  const first =
    entry(
      'Field Notes',
      48,
      'If you follow the same path every morning, the smallest change becomes a landmark.'
    ) +
    entry('Field Notes', 135, 'A trail is a memory made visible.') +
    entry('Morning Pages', 31, 'A new page invites a different answer.');
  const title = 'books/Books/Ada Vale – Field Notes.md';
  const child = 'books/Highlights/Ada Vale – Field Notes/Field Notes 48.md';
  await toggle(true);
  await sync(first);
  assert.match(read(child).trimEnd(), /landmark\. Loc\. 48$/);
  await open(child);
  await o.screenshot('default-highlight');
  await o.openSettings();
  const settings = await o.settingsWindow();
  try {
    await o.settingsPage(settings, 'Templates');
    await settings.click('.ks-types button:last-child');
    const code = await settings.evaluate("return document.querySelector('.ks-code').value");
    assert.equal(code.trimEnd(), '{{ bookLink }}\n\n{{ highlight }}');
    await settings.screenshot('default-template');
    await settings.evaluate(
      "const el=document.querySelector('.ks-code');el.value=el.value.trimEnd()+'\\n\\n## Questions';el.dispatchEvent(new Event('input',{bubbles:true}));"
    );
    await settings.click('.ks-controls .mod-cta');
    await o.sleep(400);
    await settings.screenshot('template');
  } finally {
    settings.close();
    await o.closeSettings();
  }
  assert.match(read(title), /!\[\[books\/Book highlights.base\]\]/);
  assert.match(read(child), /\[\[books\/Books\/Ada Vale – Field Notes\]\]/);
  await open(title);
  await o.screenshot('book-properties');
  assert.match(await base(), /2 results[\s\S]+landmark[\s\S]+trail/);
  await o.evaluate(`const f=app.vault.getFileByPath(${JSON.stringify(child)});
    await app.fileManager.processFrontMatter(f, data=>data.tags=['attention','practice']);
    await app.vault.append(f,'A personal thought. See [[Ada Vale – Morning Pages]].\\n');`);
  await o.sleep(450);
  const edited = read(child);
  await toggle(false);
  const next =
    first +
    entry('Field Notes', 14, 'The first hour belongs to the birds.') +
    entry('Letters', 2, 'A single book note.');
  await sync(next);
  await sync(next);
  assert.equal(read(child), edited);
  assert.match(
    read('books/Highlights/Ada Vale – Field Notes/Field Notes 14.md'),
    /## Questions/
  );
  assert.match(read('books/Books/Ada Vale – Letters.md'), /A single book note/);
  await open(title);
  assert.match(await base(), /3 results[\s\S]+birds[\s\S]+landmark[\s\S]+trail/);
  await o.screenshot('book');
  await open(child);
  await o.expect('A personal thought.');
  await o.screenshot('highlight');
  await open('books/Books/Ada Vale – Morning Pages.md');
  assert.match(await base(), /1 result[\s\S]+different answer/);
  await o.openNote('books/Book highlights.base');
  await o.expect('4 results');
  await o.screenshot('all-highlights');
  await o.openNote('books/Kindle Library.base');
  await o.expect('3 results');
  await o.screenshot('library');
  console.log(
    'Individual notes, mixed layouts, edits, tags, cross-links and repeat import passed.'
  );
}
