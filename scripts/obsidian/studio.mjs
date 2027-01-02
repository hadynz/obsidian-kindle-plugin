// Run with node scripts/obsidian/run.mjs out scripts/obsidian/studio.mjs
import assert from 'node:assert/strict';

export default async function (o) {
  await o.openSettings();
  const page = await o.settingsWindow();
  const run = page.evaluate;
  const click = (sel) => run(`document.querySelector(${JSON.stringify(sel)}).click()`);
  const go = (name) => o.settingsPage(page, name);
  const back = () => go('Back');
  const text = (sel) =>
    run(`return document.querySelector(${JSON.stringify(sel)})?.innerText`);
  const set = (sel, value, event = 'input') =>
    run(
      `const el=document.querySelector(${JSON.stringify(sel)});el.value=${JSON.stringify(
        value
      )};el.dispatchEvent(new Event('${event}',{bubbles:true}))`
    );
  const toggle = '.ks-tools button:first-child';
  const pop = '.ks-tools button:last-child';
  const leaves = "app.workspace.getLeavesOfType('kindle-settings-preview')";
  const popped = () => o.evaluate(`return ${leaves}[0]?.view.contentEl?.innerText ?? ''`);
  const tab = (i) => click('.ks-types button:nth-child(' + i + ')');
  const action = (label) =>
    run(
      `[...document.querySelectorAll('.ks-controls button')].find(b=>b.textContent===${JSON.stringify(
        label
      )} && !b.hidden).click()`
    );
  const disabled = () =>
    run('return document.querySelector(".ks-controls .mod-cta").disabled');
  const shot = async (name) => {
    await o.sleep(250);
    await page.screenshot(name);
  };
  const fit = async () =>
    assert.deepEqual(
      await run(
        `return [...document.querySelectorAll('.ks-banner,.ks-about,.ks-page,.ks-studio,.ks-controls,.ks-preview,.ks-paper,.ks-region')].filter(el=>el.scrollWidth>el.clientWidth+2).map(el=>[el.className,el.clientWidth,el.scrollWidth])`
      ),
      []
    );
  try {
    await o.until(
      'Settings home',
      () => run("return !!document.querySelector('a.ks-companion')"),
      5
    );
    await run(
      "document.querySelector('.vertical-tab-nav-item.is-active')?.scrollIntoView({block:'center'})"
    );
    await shot('home');
    const bounds =
      await run(`return [...document.querySelectorAll('a.ks-companion,.ks-about button')].map(el=>{
      const b=el.getBoundingClientRect();
      return b.top>=0 && b.bottom<=innerHeight && el.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2));
    })`);
    assert.deepEqual(bounds, [true, true, true, true, true]);
    await fit();
    const version = await o.evaluate(
      "return app.plugins.plugins['obsidian-kindle-plugin'].manifest.version"
    );
    const repo = 'https://github.com/hadynz/obsidian-kindle-plugin';
    const links = [
      'https://hady.geek.nz/reread/?utm_source=obsidian',
      repo + '/releases/tag/' + version,
      repo + '#readme',
      'https://github.com/sponsors/hadynz',
      'https://www.buymeacoffee.com/hadynz',
    ];
    for (const [i, link] of links.entries()) {
      await run(`document.querySelectorAll('a.ks-companion,.ks-about button')[${i}].click()`);
      await o.until(link, () => o.sentToBrowser().includes(link), 4);
    }
    console.log('Banner and all four About links visible and handed off to the browser');
    await run("document.body.classList.replace('theme-light','theme-dark')");
    await shot('dark');
    await run("document.body.classList.replace('theme-dark','theme-light')");
    await go('Library');
    await shot('library');
    await fit();
    assert(!/New filename\b|Original title\b|Way of Kings/.test(await text('body')));
    await click(toggle);
    assert((await text('.ks-path')).includes('The Way of Kings.md'));
    await click('[data-key="cleanup"] .checkbox-container');
    assert((await text('.ks-path')).includes('The Way of Kings (The Stormlight Archive).md'));
    await click('.ks-covers button:nth-child(2)');
    assert((await text('.ks-path')).includes('三体（精装版）.md'));
    await shot('inline');
    await fit();
    await click(toggle);
    await run(
      "Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Add titles').click()"
    );
    await o.until(
      'Ignored books',
      () => run("return !!document.querySelector('.ks-ignored')"),
      5
    );
    assert(
      await run(
        "return document.querySelector('.ks-ignored').placeholder.includes('The Way of Kings')"
      )
    );
    await shot('ignored');
    await set('.ks-ignored', 'tHE wAY\nCairo');
    assert((await text('.modal [role="status"]')).includes('Midnight in Cairo'));
    await click('.modal-button-container .mod-cta');
    await back();
    await go('Sync');
    await set('.ks-region select', 'poland', 'change');
    assert.equal(
      await run("return document.querySelector('.ks-region select').selectedOptions[0].text"),
      'Poland (amazon.pl)'
    );
    assert((await text('.ks-region')).includes('read.amazon.com/notebook'));
    await shot('sync-poland');
    await fit();
    await set('.ks-region select', 'france', 'change');
    assert((await text('.ks-region')).includes('lire.amazon.fr/notebook'));
    await shot('sync');
    await fit();
    await back();
    assert(await run("return document.body.innerText.includes('amazon.fr')"));
    await go('Book metadata');
    assert((await text('[data-key="metadata"]')).includes('amazon.fr'));
    await shot('metadata');
    await fit();
    await back();
    await go('Templates');
    await set('.ks-code', '{{ title');
    assert(await disabled());
    await action('Discard edits');
    assert(!(await disabled()));
    await click(pop);
    await o.until(
      'preview window',
      async () => (await popped()).includes('三体（精装版）.md'),
      8
    );
    await set('.ks-code', '{{ title }} - ');
    await click('.ks-controls .ks-link');
    await set('.ks-variables input', 'asin');
    await click('.ks-variables button:not([hidden])');
    assert((await popped()).includes('B000DEMO01'));
    await action('Use template');
    assert(await disabled());
    await shot('template');
    await back();
    await go('Library');
    assert(await run("return !document.querySelector('[data-key=format]')?.offsetWidth"));
    assert((await popped()).includes('B000DEMO01'));
    await back();
    await go('Templates');
    await action('Use built-in format');
    assert(!(await popped()).includes('B000DEMO01'));
    await action('Load saved template');
    assert((await popped()).includes('B000DEMO01'));
    await action('Discard edits');
    await tab(3);
    await set('.ks-code', '{{ note }}');
    assert(await disabled());
    await set('.ks-code', '> {{ text }}');
    assert(!(await disabled()));
    await tab(2);
    await set('.ks-code', '{{ title }}');
    assert(await disabled());
    await tab(3);
    assert.equal(await run("return document.querySelector('.ks-code').value"), '> {{ text }}');
    await run("document.body.classList.replace('theme-light','theme-dark')");
    await shot('template-dark');
    await run("document.body.classList.replace('theme-dark','theme-light')");
    await back();
    await go('Library');
    assert(await run("return !!document.querySelector('[data-key=format]')?.offsetWidth"));
    await back();
    await go('Notes and highlights');
    assert(await run("return !!document.querySelector('[data-key=breaks]')?.offsetWidth"));
    assert(await run("return !document.querySelector('.ks-page,.mod-navigable')"));
    await shot('notes');
    await fit();
    await set('[data-key=style] select', 'Marked', 'change');
    await o.until(
      'live changes across pages',
      () => o.evaluate(`return !!${leaves}[0]?.view.contentEl.querySelector('mark')`),
      5
    );
    const preview = await o.window((w) => w.title.toLowerCase().includes('kindle preview'), 5);
    try {
      await preview.screenshot('popout');
      await preview.click('.ks-covers button:first-child');
    } finally {
      preview.close();
    }
    assert((await popped()).includes('matches your ignore list'));
    await click(pop);
    await o.until('return to settings', () => o.evaluate(`return !${leaves}.length`), 5);
    // Closing an active pop-out can put the vault above Settings. Obsidian
    // pauses page transitions while a window is hidden.
    await page.bringToFront();
    await o.until('foreground settings', () => run('return !document.hidden'), 5);
    await shot('preview');
    assert(await run("return document.querySelector('.ks-markdown h1')?.offsetHeight>0"));
    await click('.ks-views button:last-child');
    assert((await text('.ks-paper pre')).includes('==The smallest'));
    assert(!(await text('.ks-paper pre')).includes('^ref-'));
    await shot('clean-markdown');
    await click('[data-key="includeBlockIds"] .checkbox-container');
    assert(
      await run("return !!document.querySelector('[data-key=hideBlockIds]')?.offsetWidth")
    );
    assert((await text('.ks-paper pre')).includes('^ref-'));
    await shot('linked-markdown');
    await click('[data-key="includeBlockIds"] .checkbox-container');
    assert(
      await run("return !document.querySelector('[data-key=hideBlockIds]')?.offsetWidth")
    );
    assert(!(await text('.ks-paper pre')).includes('^ref-'));
    await click('.ks-views button:first-child');
    await run(
      "const el = document.querySelector('.ks-studio'); el.style.maxWidth='345px'; el.scrollIntoView({block:'start'})"
    );
    await fit();
    await shot('narrow');
    await click(toggle);
    await back();
    await go('Templates');
    assert.equal(await run("return document.querySelector('.ks-code').value"), '> {{ text }}');
    await click(pop);
    await o.until('reopen preview', async () => (await popped()).includes('Kings'), 8);
  } catch (error) {
    await shot('failure');
    throw error;
  } finally {
    page.close();
    await o.closeSettings();
  }
  await o.until(
    'preview closes with settings',
    () => o.evaluate(`return !${leaves}.length`),
    5
  );
  const saved = await o.evaluate(
    "return await app.plugins.plugins['obsidian-kindle-plugin'].loadData()"
  );
  assert.equal(saved.amazonRegion, 'france');
  assert.equal(saved.appearance.style, 'Marked');
  assert.equal(saved.includeBlockIds, false);
  assert.deepEqual(saved.ignoredBooks, ['tHE wAY', 'Cairo']);
  assert(saved.inactiveTemplates.fileNameTemplate.includes('asin'));
  assert(!saved.fileNameTemplate && !saved.fileTemplate && !saved.highlightTemplate);
  console.log(
    'Settings navigation, preview, template validation and recovery, region, ignored titles, links and layout passed'
  );
}
