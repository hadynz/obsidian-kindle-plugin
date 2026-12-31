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
    await click('[data-key="cleanup"] .checkbox-container');
    assert(
      await run(
        "return document.body.innerText.includes('The Way of Kings (The Stormlight Archive).md')"
      )
    );
    await go('Filename template');
    await click('.ks-covers button:nth-child(2)');
    assert((await text('.ks-path')).includes('三体（精装版）.md'));
    await set('.ks-code', '{{ title');
    assert(await run('return document.querySelector(".ks-controls .mod-cta").disabled'));
    await set('.ks-code', '{{ title }} - ');
    await click('.ks-between .ks-link');
    await set('.ks-variables input', 'asin');
    await click('.ks-variables button:not([hidden])');
    await click('.ks-controls .mod-cta');
    await shot('template');
    assert((await text('.ks-path')).includes('B000DEMO01'));
    await back();
    assert(await run("return !document.querySelector('[data-key=format]')?.offsetWidth"));
    await go('Filename template');
    await click('.ks-simple');
    assert(!(await text('.ks-path')).includes('B000DEMO01'));
    await back();
    assert(await run("return !!document.querySelector('[data-key=format]')?.offsetWidth"));
    await go('Filename template');
    assert(await run("return document.querySelector('.ks-code').value.includes('asin')"));
    await back();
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
    await set('.ks-region select', 'france', 'change');
    assert((await text('.ks-region')).includes('lire.amazon.fr/notebook'));
    assert((await text('[data-key="metadata"]')).includes('amazon.fr'));
    await shot('sync');
    await fit();
    await back();
    assert(await run("return document.body.innerText.includes('amazon.fr')"));
    await go('Templates');
    await go('Highlight template');
    await set('.ks-code', '{{ note }}');
    assert(await run('return document.querySelector(".ks-controls .mod-cta").disabled'));
    await set('.ks-code', '> {{ text }}');
    assert(!(await run('return document.querySelector(".ks-controls .mod-cta").disabled')));
    await back();
    await go('Book template');
    await set('.ks-code', '{{ title }}');
    assert(await run('return document.querySelector(".ks-controls .mod-cta").disabled'));
    await back();
    await go('Highlight template');
    assert.equal(await run("return document.querySelector('.ks-code').value"), '> {{ text }}');
    await back();
    await back();
    await go('Notes and highlights');
    await shot('notes');
    await go('More formatting');
    await go('Highlight template');
    assert.equal(await run("return document.querySelector('.ks-code').value"), '> {{ text }}');
    await back();
    await back();
    await fit();
    await set('[data-key=style] select', 'Marked', 'change');
    assert(
      await run("return !document.querySelector('[data-key=hideBlockIds]')?.offsetWidth")
    );
    await go('Preview note');
    await click('.ks-covers button:first-child');
    await shot('preview');
    assert(await run("return document.querySelector('.ks-markdown h1')?.offsetHeight>0"));
    await click('.ks-views button:last-child');
    assert((await text('.ks-paper pre')).includes('==The smallest'));
    assert(!(await text('.ks-paper pre')).includes('^ref-'));
    await shot('clean-markdown');
    await back();
    await click('[data-key="includeBlockIds"] .checkbox-container');
    assert(
      await run("return !!document.querySelector('[data-key=hideBlockIds]')?.offsetWidth")
    );
    await go('Preview note');
    assert((await text('.ks-paper pre')).includes('^ref-'));
    await shot('linked-markdown');
    await back();
    await click('[data-key="includeBlockIds"] .checkbox-container');
    await go('More formatting');
    assert(await run("return !!document.querySelector('[data-key=breaks]')?.offsetWidth"));
    await back();
    await go('Preview note');
    assert(!(await text('.ks-paper pre')).includes('^ref-'));
    await click('.ks-views button:first-child');
    await run("document.querySelector('.ks-studio').style.maxWidth='345px'");
    await fit();
    await shot('narrow');
  } catch (error) {
    await shot('failure');
    throw error;
  } finally {
    page.close();
    await o.closeSettings();
  }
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
