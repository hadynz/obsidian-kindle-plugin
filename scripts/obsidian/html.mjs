// Run with node scripts/obsidian/run.mjs out scripts/obsidian/html.mjs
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
    })
  );
}

const page = (heading, text) =>
  `<div class="noteHeading">${heading}</div><div class="noteText">${text}</div>`;
const notebook = (title, author, body) =>
  `<div class="bookTitle">${title}</div><div class="authors">${author}</div>${body}`;
const passage = page('Highlight (Yellow) - Location 42', 'A quiet beginning.');
const selections = [
  ['first.html', notebook('The Way of Kings', 'Brandon Sanderson', passage)],
  [
    'latest.html',
    notebook(
      'The Way of Kings',
      'Brandon Sanderson',
      passage +
        page('Note - Location 42', 'My own observation.') +
        page('Highlight (Blue) - Location 20', 'Another passage.')
    ),
  ],
  [
    'cairo.htm',
    notebook(
      'Midnight in Cairo',
      'Raphael Cormack',
      page('Highlight - Page 19', 'A page without a location.') +
        page('Note - Page 24', 'Standalone thought.')
    ),
  ],
  ['ignored.html', notebook('Outliers', 'Malcolm Gladwell', passage)],
];

export default async function (o) {
  await o.command('kindle-sync');
  await o.evaluate(`const menu=document.querySelector('.choices select');
    menu.value='kindle-html'; menu.dispatchEvent(new Event('change',{bubbles:true}));`);
  await o.expect('Choose HTML files');
  await o.screenshot('html-source');

  // Exercise the real picker handler with browser File objects. Only replace
  // the system dialog interaction, which is outside the Obsidian window.
  async function choose(files) {
    await o.evaluate(`
      const original=HTMLInputElement.prototype.click;
      let opened=false;
      HTMLInputElement.prototype.click=function(){
        if(this.type!=='file'||!this.multiple||!this.accept.includes('.html')||!this.accept.includes('.htm')) throw Error('Wrong picker');
        opened=true;
        if(!${files.length})return;
        const data=new DataTransfer();
        for(const [name,content] of ${JSON.stringify(files)})
          data.items.add(new File([content], name, {type:'text/html'}));
        this.files=data.files;
        this.dispatchEvent(new Event('change'));
      };
      try{
        const button=Array.from(document.querySelectorAll('.modal button')).find(b=>b.innerText.trim()==='Choose HTML files');
        button.click();
        if(!opened)throw Error('Picker did not open');
      }finally{HTMLInputElement.prototype.click=original;}`);
  }
  const notes = () =>
    o.evaluate(
      `return await Promise.all(app.vault.getMarkdownFiles().map(async f=>({path:f.path, text:await app.vault.read(f)})))`
    );
  await choose([]);
  assert.equal((await notes()).length, 0);
  await choose([...selections, ['incomplete.html', '<html>Missing title</html>']]);
  await o.expect('Skipped 1 unreadable HTML file');
  await o.expect('4 highlights added');
  await o.expect('3 books · Kindle HTML');
  // Move hover focus off the centred search field before taking screenshots.
  await o.evaluate(
    `document.querySelector('.run-results input')?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))`
  );
  await o.screenshot('html-results');
  const first = await notes();
  assert.equal(first.length, 2);
  const way = first.find((f) => f.path.includes('Way of Kings'));
  assert.equal(way.text.split('A quiet beginning.').length, 2);
  assert(way.text.includes('My own observation.'));
  assert(way.text.indexOf('Another passage.') < way.text.indexOf('A quiet beginning.'));
  const cairo = first.find((f) => f.path.includes('Cairo'));
  assert(cairo.text.includes('Page 19') && cairo.text.includes('Standalone thought.'));
  assert(!cairo.text.includes('kindle://'));
  await o.evaluate(`const f=app.vault.getFileByPath(${JSON.stringify(way.path)});
    await app.vault.modify(f,(await app.vault.read(f))+'\\nMy local edits\\n');`);
  const edited = await notes();
  await choose(selections);
  await o.expect('0 added');
  await o.expect('Unchanged');
  assert.deepEqual(await notes(), edited);
  await o.evaluate("document.querySelector('[data-outcome=unchanged]').click()");
  await o.evaluate("document.querySelector('.results-list .entry').click()");
  await o.expect('Kindle HTML export');
  await o.screenshot('html-details');
  await o.closeModals();
  const clippings = path.join(o.vault, 'My Clippings.txt');
  fs.writeFileSync(
    clippings,
    [
      'Getting Things Done (David Allen)',
      '- Your Highlight on Location 42 | Added on Monday, January 2, 2023 1:00:00 PM',
      '',
      'A quiet beginning.',
      '==========',
      '',
    ].join('\n')
  );
  await o.command('kindle-sync');
  await o.importClippings(clippings);
  const original = (await notes()).find((f) => f.path.includes('Getting Things Done'));
  assert(original);
  await o.closeModals();
  await o.command('kindle-sync');
  await o.evaluate(`const menu=document.querySelector('.choices select');
    menu.value='kindle-html'; menu.dispatchEvent(new Event('change',{bubbles:true}));`);
  await o.expect('Choose HTML files');
  await choose([
    [
      'tasks.html',
      notebook(
        'Getting Things Done',
        'David Allen',
        passage + page('Highlight - Location 57', 'Added from HTML.')
      ),
    ],
  ]);
  await o.expect('1 highlight added');
  const combined = await notes();
  assert.equal(combined.length, 3);
  const updated = combined.find((f) => f.path === original.path);
  assert.equal(updated.text.split('A quiet beginning.').length, 2);
  assert(updated.text.includes('Added from HTML.'));
  console.log('My Clippings and HTML shared one note and added only the new passage');
  console.log(
    'Multiple files, merged snapshots, page-only highlights, notes, ignored book, partial retry and local edits passed'
  );
}
