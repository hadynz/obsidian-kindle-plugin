// Run with node scripts/obsidian/run.mjs out scripts/obsidian/studio.mjs
import assert from 'node:assert/strict';

export default async function (o) {
  await o.openSettings();
  const page = await o.window((w) => w.title.startsWith('Settings'));
  const run = page.evaluate;
  const click = (sel) => run(`document.querySelector(${JSON.stringify(sel)}).click()`);
  const tab = (name) => click(`.ks-nav [data-tab="${name}"]`);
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
        `return [...document.querySelectorAll('.ks-body,.ks-studio,.ks-controls,.ks-preview,.ks-types,.ks-types button,.ks-nav,.ks-paper')].filter(el=>el.scrollWidth>el.clientWidth+2).map(el=>[el.className,el.clientWidth,el.scrollWidth])`
      ),
      []
    );
  try {
    await o.until('Studio', () => run('return !!document.querySelector(".ks-studio")'), 5);
    assert(await run("return !!document.querySelector('.ks-studio > .ks-nav:first-child')"));
    await page.click('.ks-nav [data-tab="Library"]');
    await shot('library');
    assert(
      await run(`const panel = document.querySelector('.ks-studio');
      return panel.parentElement.parentElement.clientWidth <= 570 ||
        document.querySelector('.ks-controls').offsetTop === document.querySelector('.ks-preview').offsetTop;`)
    );
    assert(await run("return document.querySelector('.ks-markdown h1')?.offsetHeight>0"));
    assert((await text('.ks-path')).includes('Brandon Sanderson – The Way of Kings.md'));
    await fit();
    await click('.ks-covers button:nth-child(2)');
    assert((await text('.ks-path')).includes('刘慈欣 – 三体.md'));
    await click('[data-key="cleanup"] .checkbox-container');
    assert((await text('.ks-path')).includes('三体（精装版）.md'));
    await shot('full-title');
    await click('.ks-controls .ks-link');
    await set('.ks-code', '{{ title');
    assert(await run('return document.querySelector(".ks-controls .mod-cta").disabled'));
    await set('.ks-code', '{{ title }} - ');
    await click('.ks-between .ks-link');
    await set('.ks-variables input', 'asin');
    await click('.ks-variables button:not([hidden])');
    await click('.ks-controls .mod-cta');
    await shot('template');
    assert((await text('.ks-path')).includes('B000DEMO01'));
    await tab('Library');
    await click('.ks-simple');
    assert(!(await text('.ks-path')).includes('B000DEMO01'));
    await click('.ks-controls .ks-link');
    assert(await run("return document.querySelector('.ks-code').value.includes('asin')"));
    await tab('Library');
    await click('.ks-controls .setting-item:last-child button');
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
    await tab('Sync');
    await set('.ks-region select', 'france', 'change');
    assert((await text('.ks-region')).includes('lire.amazon.fr/notebook'));
    assert((await text('[data-key="metadata"]')).includes('amazon.fr'));
    await shot('sync');
    await fit();
    await tab('Templates');
    await click('[data-template="highlightTemplate"]');
    await set('.ks-code', '{{ note }}');
    assert(await run('return document.querySelector(".ks-controls .mod-cta").disabled'));
    await set('.ks-code', '> {{ text }}');
    assert(!(await run('return document.querySelector(".ks-controls .mod-cta").disabled')));
    await click('[data-template="fileNameTemplate"]');
    await tab('Notes');
    await click('.ks-covers button:first-child');
    await shot('notes');
    await fit();
    await click('.ks-styles button:last-child');
    await click('.ks-views button:last-child');
    assert((await text('.ks-paper pre')).includes('==The smallest'));
    assert(!(await text('.ks-paper pre')).includes('^ref-'));
    assert.equal(await text('[data-key="hideBlockIds"]'), undefined);
    await shot('clean-markdown');
    await click('[data-key="includeBlockIds"] .checkbox-container');
    assert((await text('.ks-paper pre')).includes('^ref-'));
    assert((await text('[data-key="hideBlockIds"]')).includes('Live Preview'));
    await shot('linked-markdown');
    await click('[data-key="includeBlockIds"] .checkbox-container');
    assert(!(await text('.ks-paper pre')).includes('^ref-'));
    await click('.ks-views button:first-child');
    await click('.ks-footer button');
    await o.until(
      'Re:read in About',
      () => run("return !!document.querySelector('a.ks-companion')"),
      5
    );
    await shot('about');
    assert.equal(
      await run("return document.querySelector('a.ks-companion').href"),
      'https://hady.geek.nz/reread/?utm_source=obsidian'
    );
    await click('a.ks-companion');
    await o.until(
      'Open re:read',
      () => o.sentToBrowser().includes('https://hady.geek.nz/reread/?utm_source=obsidian'),
      5
    );
    await run(
      "document.querySelector('.ks-companion')?.closest('.modal').querySelector('.modal-header-button,.modal-close-button')?.click()"
    );
    await run("document.body.classList.replace('theme-light','theme-dark')");
    await shot('dark');
    await run("document.querySelector('.ks-studio').parentElement.style.maxWidth='345px'");
    await tab('Templates');
    await fit();
    await shot('narrow');
  } finally {
    page.close();
    await o.closeSettings();
  }
  console.log(
    'Studio preview, template validation and recovery, region, ignored titles, links and layout passed'
  );
}
