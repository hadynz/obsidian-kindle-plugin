// Run with node scripts/obsidian/run.mjs out scripts/obsidian/results.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

export function prepare(plugin) {
  fs.writeFileSync(
    path.join(plugin, 'data.json'),
    JSON.stringify({
      appearance: {},
      highlightsFolder: 'books',
      fileNameTemplate: '{{ title }}',
      ignoredBooks: ['Outliers'],
      includeBlockIds: false,
      downloadBookMetadata: false,
    })
  );
}

const books = [
  ['The Way of Kings', 'Brandon Sanderson'],
  ['Getting Things Done', 'David Allen'],
  ['Midnight in Cairo', 'Raphael Cormack'],
  ['The Three-Body Problem', 'Cixin Liu'],
  ['Immunity to Change', 'Robert Kegan and Lisa Lahey'],
  ['One Hundred Years of Solitude', 'Gabriel García Márquez'],
  ['Outliers', 'Malcolm Gladwell'],
  ['Quiet Places', 'Ada Example'],
  ['The Last Lecture', 'Randy Pausch'],
];
function clip(i, n = 1) {
  const [title, author] = books[i];
  return [
    title + ' (' + author + ')',
    '- Your Highlight on Location ' +
      (i * 20 + n) +
      ' | Added on Monday, January 2, 2023 1:00:00 PM',
    '',
    'Test passage ' + i + ' ' + n,
    '==========',
    '',
  ].join('\n');
}
export default async function (o) {
  const source = path.join(o.vault, 'My Clippings.txt');
  async function sync(text) {
    fs.writeFileSync(source, text);
    await o.command('kindle-sync');
    await o.importClippings(source);
  }
  const click = (selector) =>
    o.evaluate(
      `const b=document.querySelector(${JSON.stringify(
        selector
      )});if(!b)throw Error(document.querySelector('.modal')?.innerText);b.click()`
    );
  const find = (text) =>
    o.evaluate(
      `const field=document.querySelector('.find input'); field.value=${JSON.stringify(
        text
      )};field.dispatchEvent(new Event('input',{bubbles:true}))`
    );
  const visible = () => o.evaluate(`return document.querySelector('.run-results')?.innerText`);
  await sync([0, 1, 2, 3, 4, 5].map((i) => clip(i)).join(''));
  await o.expect('6 highlights added');
  await o.closeModals();
  await o.evaluate(`
   await app.vault.create('books/Quiet.md','---\\nkindle-title: "Quiet Places: Field Notes"\\nkindle-author: Ada Example\\nkindle-asin: SAMPLE\\nkindle-bookId: 12\\n---\\nMy edits ^ref-12\\n');
   await app.vault.create('books/Books/The Last Lecture.md','Private journal');
 `);
  await sync(books.map((_, i) => clip(i)).join('') + clip(0, 2) + clip(1, 2) + clip(0, 3));
  await o.expect('9 books');
  const groups = await o.evaluate(
    `return Object.fromEntries([...document.querySelectorAll('[data-outcome]')].map(b=>[b.dataset.outcome,b.querySelector('.total').textContent]))`
  );
  assert.deepEqual(groups, {
    updated: '2',
    unchanged: '4',
    ignored: '1',
    review: '1',
    failed: '1',
  });
  await o.screenshot('summary');
  await click('[data-outcome=updated]');
  await o.expect('The Way of Kings');
  await o.expect('Sync results');
  await o.screenshot('updated');
  await click('.results-list .entry');
  await o.expect('Line 1');
  await o.expect('Book sync result');
  assert((await visible()).includes('books/Books/The Way of Kings.md'));
  assert((await visible()).includes('Already tracked'));
  await o.screenshot('detail');
  await click('.back');
  await click('.back');
  await find('garcia');
  await o.expect('One Hundred Years');
  await o.screenshot('search');
  await find('unknown book');
  await o.expect('No matching books');
  await o.expect('My Clippings.txt');
  await find('Outliers');
  await click('.results-list .entry');
  await o.expect('ignored books list');
  await click('.back');
  await click('.back');
  await click('[data-outcome=failed]');
  await click('.results-list .entry');
  await o.expect('A file already exists');
  await click('.back');
  await click('.back');
  await click('[data-outcome=review]');
  await click('.results-list .entry');
  await o.expect('similar title');
  await click('.run-results .mod-cta');
  await o.expect('Same book?');
  await o.expect('1 of 1');
  await o.evaluate(
    "Array.from(document.querySelectorAll('.book-review button')).find(b=>b.innerText.trim()==='Back').click()"
  );
  await o.expect('9 books');
  await o.evaluate("document.body.classList.replace('theme-light','theme-dark')");
  await o.screenshot('summary-dark');
  await o.evaluate("document.querySelector('.kp-shelf-modal').style.width='350px'");
  await o.screenshot('narrow');
  await o.closeModals();
  await o.command('kindle-sync');
  await o.expect('View last sync results');
  await o.screenshot('reopen');
  await click('.stats .last');
  await find('the way of kings');
  await click('.results-list .entry');
  await o.expect('Open note');
  await click('.open-note');
  await o.until(
    'right note opened',
    () =>
      o.evaluate(
        "return !document.querySelector('.kp-shelf-modal')&&app.workspace.getActiveFile()?.path==='books/Books/The Way of Kings.md'"
      ),
    5
  );
  assert.equal(
    await o.evaluate(
      "return app.vault.read(app.vault.getFileByPath('books/Books/The Last Lecture.md'))"
    ),
    'Private journal'
  );
  await sync(
    Array.from({ length: 55 }, (_, i) =>
      clip(6).replace('Outliers', 'Outliers Vol ' + i)
    ).join('')
  );
  await o.expect('55 books');
  await o.expect('Includes 1 from an earlier sync');
  await click('[data-outcome=ignored]');
  const size = () =>
    o.evaluate("return document.querySelectorAll('.results-list .entry').length");
  assert.equal(await size(), 50);
  await click('.results-list .more');
  assert.equal(await size(), 55);
  await find('Vol 54');
  assert.equal(await size(), 1);
  console.log(
    'All five outcomes, search, back, last results, note navigation and collision safety passed'
  );
}
