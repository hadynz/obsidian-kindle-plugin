// Run after npm run build with node scripts/obsidian/run.mjs out scripts/obsidian/notebook.mjs
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';

let root;
let server;
let login;
let holdLogin = true;

// Use a local notebook and a separate sign-in origin. Only the throwaway copy
// in the test vault changes. No Amazon account or metadata requests are needed.
export async function prepare(plugin) {
  login = http.createServer((req, res) => res.end('Sign in')).listen(0, '127.0.0.1');
  await once(login, 'listening');
  server = http.createServer(serve).listen(0, '127.0.0.1');
  await once(server, 'listening');
  root = 'http://127.0.0.1:' + server.address().port;
  const file = path.join(plugin, 'main.js');
  const bundle = fs.readFileSync(file, 'utf8');
  // The marketplace table stores reader origins and derives the notebook path.
  const reader = 'https://read.amazon.com';
  assert(bundle.includes(reader));
  fs.writeFileSync(file, bundle.replaceAll(reader, root));
  fs.writeFileSync(
    path.join(plugin, 'data.json'),
    JSON.stringify({ downloadBookMetadata: false })
  );
}

let mode = 'initial';
let requests = 0;
let resourceRequests = 0;
let addFirstHighlight = false;
let addSecondHighlight = false;
let revision = 0;
let restrictExport = false;
const book = (id) =>
  `<div class="kp-notebook-library-each-book" id="${id}"><h2 class="kp-notebook-searchable">Shared title</h2><p class="kp-notebook-searchable">By: Person ${id}</p><input id="kp-notebook-annotated-date" value="Monday November ${
    mode === 'limited' && id !== 'EMPTY'
      ? 24
      : id === 'ONE' && revision
      ? 18 + revision
      : id === 'EMPTY'
      ? addFirstHighlight
        ? 18
        : 15
      : mode === 'initial'
      ? 15
      : mode === 'dateOnly'
      ? 17
      : 16
  }, 2021"></div>`;
const row = (id, num) =>
  `<div class="a-row a-spacing-base" id="row-${id}-${num}"><span id="annotationNoteHeader">Location: 1,23${num}</span><input id="kp-annotation-location" value="123${num}"><div class="kp-notebook-highlight kp-notebook-highlight-yellow"><span id="highlight">Text for ${id} ${num}</span></div><div class="kp-notebook-note"></div></div>`;
const note = (num) =>
  row('ONE', num).replace(
    /<span id="highlight">[^<]+<\/span>/,
    `<span id="note">Memo ${num}</span>`
  );
const marker = '<input id="kp-notebook-check-validity">';
function serve(req, res) {
  const u = new URL(req.url, root);
  const id = u.searchParams.get('asin');
  res.setHeader('Content-Type', 'text/html; charset=UTF-8');
  if (u.pathname === '/resource') resourceRequests++;
  if (u.pathname !== '/notebook') return res.end('');
  if (holdLogin) {
    res.writeHead(302, { Location: 'http://127.0.0.1:' + login.address().port + '/login' });
    return res.end();
  }
  if (mode === 'images') {
    if (!id) {
      return res.end(
        marker +
          book('IMAGES').replace('Shared title', 'Illustrated guide') +
          '<input class="kp-notebook-library-next-page-start">'
      );
    }
    requests++;
    const fields = (token) =>
      '<input class="kp-notebook-annotations-next-page-start" value="' +
      token +
      '"><input class="kp-notebook-content-limit-state">';
    const token = u.searchParams.get('token');
    if (!token) return res.end(fields('images'));
    if (token === 'gap') return res.end(fields('text'));
    if (token === 'text') return res.end(row(id, 3) + fields('last'));
    if (token === 'last') return res.end(fields(''));
    if (token !== 'images') return res.end('bad token');
    return res.end(
      row(id, 1).replace('Text for IMAGES 1', `<img src="${root}/resource">`) +
        row(id, 2).replace(
          '<span id="highlight">Text for IMAGES 2</span>',
          '<span class="kp-notebook-highlight-empty-text"></span><span id="note">Diagram memo</span>'
        ) +
        `<script src="${root}/resource"></script>` +
        fields('gap')
    );
  }
  if (!id) {
    if (!u.search)
      return res.end(
        marker +
          book('ONE') +
          '<input class="kp-notebook-library-next-page-start" value="abc%2B1">'
      );
    if (u.search === '?library=list&token=abc%2B1')
      return res.end('<input class="kp-notebook-library-next-page-start" value="next">');
    if (u.search === '?library=list&token=next')
      return res.end(
        book('TWO') +
          book('EMPTY') +
          '<input class="kp-notebook-library-next-page-start" value="last">'
      );
    if (u.search === '?library=list&token=last')
      return res.end('<input class="kp-notebook-library-next-page-start">');
    return res.end('bad token');
  }
  requests++;
  if (id === 'EMPTY' && !addFirstHighlight) {
    return res.end(
      '<input class="kp-notebook-annotations-next-page-start"><input class="kp-notebook-content-limit-state">'
    );
  }
  const isSecond = u.searchParams.get('token');
  if (isSecond && mode === 'broken') return res.end('<input type="password">');
  const more = id !== 'EMPTY' && mode !== 'initial' && !isSecond;
  res.end(
    row(id, isSecond ? 2 : 1) +
      (mode === 'limited' && !isSecond && id !== 'EMPTY' ? row(id, 6) : '') +
      (restrictExport && id === 'ONE' && isSecond
        ? row(id, 7).replace('kp-notebook-highlight-yellow', 'kp-notebook-highlight-truncated')
        : '') +
      (id === 'EMPTY' && addSecondHighlight ? row(id, 2) : '') +
      (id === 'ONE' && isSecond && revision
        ? row('ONE', 3).replace('Text for ONE 3', 'Text for ONE 1') +
          note(4) +
          (revision >= 2 ? note(5) : '')
        : '') +
      '<input class="kp-notebook-annotations-next-page-start" value="' +
      (more ? 'v%2B1' : '') +
      '"><input class="kp-notebook-content-limit-state" value="a%2B1">'
  );
}
export default async (o) => {
  try {
    const setup =
      "const p=app.plugins.plugins['obsidian-kindle-plugin']; const a=p.syncAmazon;";
    const run = () => o.evaluate(setup + 'await a.startSync();');
    const notes = async () =>
      o.evaluate(
        'return await Promise.all(app.vault.getMarkdownFiles().map(async f=>({path:f.path,content:await app.vault.read(f)})))'
      );
    await o.command('kindle-sync');
    const pending = run();
    const signIn = await o.window(
      (w) => w.url === 'http://127.0.0.1:' + login.address().port + '/login'
    );
    await o.evaluate("document.querySelector('.modal button.mod-warning').click()");
    await pending;
    await o.expect('Sync cancelled');
    assert.equal(await signIn.isOpen(), false);
    signIn.close();
    console.log('cancelled login closed, retrying in the same vault');
    holdLogin = false;
    await run();
    await o.expect('Sync complete', 5);
    const initial = await notes();
    assert.equal(initial.length, 2);
    for (const x of initial) {
      const id = path.basename(x.path).split('-')[0];
      assert(x.content.includes('Text for ' + id + ' 1'));
    }
    console.log('two editions saved independently, pages fetched', requests);
    assert.equal(requests, 3);
    await o.until(
      'the empty notebook check to reach disk',
      () =>
        o.evaluate(
          setup + 'return (await p.loadData())?.amazonChecks?.EMPTY?.empty === true;'
        ),
      5
    );
    await run();
    assert.equal(requests, 3);
    console.log('repeat: no additional requests for unchanged books');
    await o.evaluate("document.querySelector('[data-outcome=unchanged]').click()");
    await o.evaluate(
      "Array.from(document.querySelectorAll('.results-list .entry')).find(b => b.innerText.includes('Person TWO')).click()"
    );
    await o.expect('Notebook page 3');
    await o.expect('skipped the highlight download');
    await o.expect('Matched by Amazon ASIN');
    await o.until(
      'notices cleared',
      () => o.evaluate("return !document.querySelector('.notice')"),
      12
    );
    await o.screenshot('amazon-book');
    assert.equal(
      await o.evaluate("return !!document.querySelector('.run-results .metrics')"),
      false
    );
    assert.equal(requests, 3);
    await o.evaluate("document.querySelector('.run-results .back').click()");
    await o.evaluate("document.querySelector('.run-results .back').click()");
    await o.evaluate(`for (const f of app.vault.getMarkdownFiles()) {
      const content = await app.vault.read(f);
      await app.vault.modify(f, content.replace('---','---\\nowner: sample')+'\\nMy own notes\\n');
    }`);
    const before = await notes();
    mode = 'broken';
    const beforeFailure = requests;
    await run();
    assert.equal(requests - beforeFailure, 2);
    assert.deepEqual(await notes(), before);
    console.log('expired sign-in on page two leaves both notes untouched');
    mode = 'updated';
    await o.evaluate(
      setup +
        `
      const cache = app.metadataCache;
      const original = cache.getFileCache;
      cache.getFileCache = () => null;
      try { await a.startSync(); } finally { cache.getFileCache = original; }
    `
    );
    const after = await notes();
    console.log('files after cold cache', after.length);
    assert.equal(after.length, 2);
    for (const x of after) {
      const id = path.basename(x.path).split('-')[0];
      assert(x.content.includes('owner: sample') && x.content.includes('My own notes'));
      assert(x.content.includes('Text for ' + id + ' 2'));
      assert.equal(x.content.split('Text for ' + id + ' 1').length, 2);
    }
    console.log(
      'cold cache: retained owner frontmatter and notes, added new highlights only once'
    );
    await o.screenshot('cold-cache');

    // A changed Amazon date with identical highlights must not rewrite a note.
    mode = 'dateOnly';
    const beforeDateCheck = requests;
    await run();
    assert.equal(requests - beforeDateCheck, 4);
    assert.deepEqual(await notes(), after);
    await o.expect('0 added');
    await o.screenshot('no-changes');
    const beforeRepeat = requests;
    await run();
    assert.equal(requests, beforeRepeat);
    console.log('unchanged after a date-only update: zero highlight requests');

    // Opt out after upgrading. The next new book should be clean while ONE
    // and TWO continue using their original references.
    await o.closeModals();
    await o.openSettings();
    const settings = await o.settingsWindow();
    try {
      await o.settingsPage(settings, 'Notes and highlights');
      await settings.click('[data-key="includeBlockIds"] .checkbox-container');
    } finally {
      settings.close();
      await o.closeSettings();
    }
    await o.command('kindle-sync');
    addFirstHighlight = true;
    await run();
    const withNewBook = await notes();
    assert.equal(requests - beforeRepeat, 1);
    assert.equal(withNewBook.length, 3);
    const clean = withNewBook.find((note) => note.content.includes('Text for EMPTY 1'));
    assert(clean.content.includes('kindle-tracking: local-'));
    assert(!clean.content.includes('^ref-'));
    const resync = () =>
      o.evaluate(
        setup +
          `
      const f=app.vault.getFileByPath(${JSON.stringify(clean.path)});
      await a.resync(p.fileManager.mapToKindleFile(f))`
      );
    await o.until(
      'new note indexed',
      () =>
        o.evaluate(
          setup +
            `return !!p.fileManager.mapToKindleFile(app.vault.getFileByPath(${JSON.stringify(
              clean.path
            )}))`
        ),
      5
    );
    addSecondHighlight = true;
    await resync();
    const updated = (await notes()).find((n) => n.path === clean.path);
    assert(updated.content.includes('Text for EMPTY 2'));
    assert(!updated.content.includes('^ref-'));
    await resync();
    const repeated = (await notes()).find((n) => n.path === clean.path);
    assert.equal(repeated.content, updated.content);
    assert.equal(requests - beforeRepeat, 3);
    console.log('new clean book and byte-identical single-book resync alongside linked books');

    // Simulate a note created by the older plugin. Preserve the user's block links.
    await o.evaluate(String.raw`
      const f = app.vault.getMarkdownFiles().find(f => f.path.startsWith('Books/ONE-'));
      await app.vault.modify(f, (await app.vault.read(f)).replace(/(\^ref-\d+)-[\w-]+$/gm, '$1'));
    `);
    const one = async () =>
      (await notes()).find((n) => n.path.startsWith('Books/ONE-')).content;
    const legacy = (await one()).match(/\^ref-\d+$/gm);
    assert.equal(legacy.length, 2);
    for (revision = 1; revision <= 3; revision++) {
      await run();
      await o.expect('Sync complete');
      const content = await one();
      assert.equal(content.split('Text for ONE 1').length, 3);
      assert(content.includes('Memo 4'));
      if (revision >= 2) assert(content.includes('Memo 5'));
      const refs = content.match(/\^ref-[\w-]+$/gm);
      assert.equal(refs.length, revision === 1 ? 4 : 5);
      assert.equal(new Set(refs).size, refs.length);
      assert(legacy.every((ref) => refs.includes(ref)));
    }
    await o.expect('0 added');
    console.log('repeated passages and both standalone notes retained with unique references');
    revision = 3;

    // A copied Kindle note is ambiguous even when the titles and ASIN agree.
    await o.evaluate(`
      const original = app.vault.getMarkdownFiles().find(f => f.path.startsWith('Books/ONE-'));
      await app.vault.create('Duplicate.md', await app.vault.read(original));
    `);
    const duplicated = await notes();
    await run();
    await o.expect('Review matches');
    assert.deepEqual(await notes(), duplicated);
    console.log('existing duplicates flagged and left untouched');
    await o.screenshot('ambiguous');
    const click = (text) =>
      o.evaluate(
        `const el=[...document.querySelectorAll('.modal button,.modal label.option')].find(b=>b.textContent.trim().startsWith(${JSON.stringify(
          text
        )})&&b.offsetWidth); if(!el||el.disabled)throw Error('Missing '+${JSON.stringify(
          text
        )}+document.querySelector('.modal').innerText); el.click()`
      );
    await click('Review matches');
    await o.expect('matching · 0 new');
    await o.evaluate(
      `const select=document.querySelector('.book-review select'); if(select.options.length!==2)throw Error('Expected two targets');select.selectedIndex=[...select.options].findIndex(e=>e.textContent.includes('ONE-')); select.dispatchEvent(new Event('change'));`
    );
    await o.expect('matching · 0 new');
    // Let the previous direct-resync notices disappear before capturing the modal.
    await o.until(
      'notices closed',
      () => o.evaluate("return !document.querySelector('.notice')"),
      10
    );
    await o.screenshot('multiple');
    await click('Use existing note');
    await click('Review choices');
    await click('Apply choices');
    await o.expect('Manage book matches');
    assert.deepEqual(await notes(), duplicated);
    await click('Done');
    await run();
    await o.expect('0 added');
    assert.deepEqual(await notes(), duplicated);
    console.log(
      'selected an existing copy for repeat Amazon imports without rewriting either note'
    );

    // A new passage on page one must not be written if page two is restricted.
    mode = 'limited';
    restrictExport = true;
    const original = await one();
    await run();
    await o.expect('Sync finished with errors');
    await o.expect('Retry failed books');
    await o.expect('Location 1237');
    assert.equal(await one(), original);
    const two = async () =>
      (await notes()).find((n) => n.path.startsWith('Books/TWO-')).content;
    const later = await two();
    assert(later.includes('Text for TWO 6'));
    await o.until(
      'earlier resync notices to clear',
      () => o.evaluate("return !document.querySelector('.notice')"),
      12
    );
    await o.screenshot('export-limit');
    const beforeRetry = requests;
    restrictExport = false;
    await o.evaluate("document.querySelector('.kp-shelf-modal .actions .mod-cta').click()");
    await o.expect('Sync complete');
    await o.expect('1 book · Amazon retry');
    assert.equal(requests - beforeRetry, 2);
    assert((await one()).includes('Text for ONE 6'));
    assert.equal(await two(), later);
    console.log(
      'export limit preserved the first note, updated the next and retried only the restricted book'
    );

    mode = 'images';
    await o.closeModals();
    await o.command('kindle-sync');
    const beforeImages = requests;
    await run();
    await o.expect('Amazon could not display 2 highlights');
    const illustrated = async () =>
      (await notes()).find((n) => n.content.includes('Text for IMAGES 3')).content;
    const saved = await illustrated();
    assert(saved.includes('Diagram memo'));
    assert(!saved.includes('/resource'));
    await o.screenshot('missing-highlights');
    await o.evaluate("document.querySelector('[data-outcome=updated]').click()");
    await o.evaluate("document.querySelector('.results-list .entry').click()");
    await o.expect('missing images or tables');
    await o.screenshot('missing-detail');
    await o.closeModals();
    await o.command('kindle-sync');
    await run();
    await o.expect('Amazon could not display 2 highlights');
    assert.equal(requests - beforeImages, 10); // Five pages on each of two imports.
    assert.equal(await illustrated(), saved);
    assert.equal(resourceRequests, 0);
    console.log(
      'kept the note and later text across empty pages, retried without duplicates or resource loads'
    );
  } finally {
    server.close();
    login.close();
  }
};
