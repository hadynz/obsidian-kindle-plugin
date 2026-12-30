// Signs in to the real Amazon from the plugin's login window, then runs a real sync.
//
//   node scripts/obsidian/run.mjs [folder for screenshots] scripts/obsidian/amazon-login.mjs
//
// Reads the test account from KINDLE_TEST_EMAIL and KINDLE_TEST_PASSWORD. Without them it goes as
// far as Amazon's answer to a made-up email address, which is enough to see whether the login
// stays in the plugin's window. Each run is a new sign-in, so don't run it in a loop: Amazon may
// lock the account. It fails, with a screenshot, on any page it doesn't know.
const email = process.env.KINDLE_TEST_EMAIL;
const password = process.env.KINDLE_TEST_PASSWORD;
const typed = email ?? 'kindle-plugin-check@example.com'; // example.com belongs to nobody

const EMAIL = 'input[name=email]';
const PASSWORD = 'input[type=password]';
const visible = (selector) =>
  `[...document.querySelectorAll('${selector}')].some((e) => e.offsetParent)`;

export default async (o) => {
  if (Boolean(email) !== Boolean(password)) {
    throw new Error('Set both KINDLE_TEST_EMAIL and KINDLE_TEST_PASSWORD, or neither');
  }
  if (!email) console.log('no test account set: checking the email step only');

  await o.command('kindle-sync');
  await o.expect('Choose a sync method');
  await o.evaluate(`const select = document.querySelector('.modal select');
    select.value = 'amazon'; select.dispatchEvent(new Event('change', { bubbles: true }))`);
  await o.evaluate(`document.querySelector('.modal button.mod-cta').click()`);

  const login = await o.window((w) => /^https:\/\/[^/]*amazon\./.test(w.url), 60);

  // Screenshots may end up on a public pull request, so they don't show the address.
  const picture = async (name) => {
    await login.evaluate(`const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) { const n = walk.currentNode;
        n.data = n.data.replaceAll(${JSON.stringify(typed)}, 'test account') }`);
    await login.screenshot(name);
  };
  // Where the login stands. Reading a page that is being replaced fails: that is "not yet".
  const look = async () => {
    if (!(await login.isOpen())) return { step: 'signed in' };
    const away = o.sentToBrowser();
    if (away.length > 0) return { step: 'left', url: away[0].split('?')[0] };
    return login
      .evaluate(
        `if (document.readyState !== 'complete') return null;
        const heading = document.querySelector('h1')?.innerText.trim();
        const error = [...document.querySelectorAll('[role=alert], .a-alert-content')]
          .filter((e) => e.offsetParent).map((e) => e.innerText.trim()).join(' ');
        const step = ${visible(PASSWORD)} ? 'password' : ${visible(EMAIL)} ? 'email' : 'other';
        return { step, heading, error }`
      )
      .catch(() => null);
  };
  /**
   * Waits for the page after `step`, and stops with a picture if it isn't one of `wanted`. A page
   * that is still loading looks like one we don't know, so such a page must stay the same a while.
   */
  const after = async (step, wanted) => {
    let now;
    let since = Date.now();
    await o
      .until(
        `the page after "${step}"`,
        async () => {
          const seen = await look();
          if (JSON.stringify(seen) !== JSON.stringify(now)) since = Date.now();
          now = seen;
          if (!now || (now.step === step && !now.error)) return false;
          const known = now.step !== 'other' && now.step !== step;
          return known || Date.now() - since > 5000;
        },
        45
      )
      .catch(() => {});
    if (now && wanted.includes(now.step)) return now;
    if (await login.isOpen()) await picture(`login-stopped-after-${step}`);
    if (now?.step === 'left') {
      throw new Error(`The login left the plugin's window for the system browser: ${now.url}`);
    }
    throw new Error(`The login stopped after "${step}": ${JSON.stringify(now ?? null)}`);
  };

  await after('opening', ['email']);
  await picture('login-email');
  await login.click(EMAIL);
  await login.type(typed);
  await login.click('#continue');

  if (!email) {
    const next = await after('email', ['other']); // "Looks like you're new to Amazon"
    await picture('login-after-email');
    console.log('stayed in the plugin window; Amazon says:', next.heading);
    return;
  }

  await after('email', ['password']);
  await picture('login-password');
  await login.click(PASSWORD);
  await login.type(password);
  await login.click('#signInSubmit');
  await after('password', ['signed in']);
  console.log('signed in');

  await o.expect('Sync complete', 300);
  await o.screenshot('after-amazon-sync');
  await o.closeModals();
  const notes = await o.evaluate(`return app.vault.getMarkdownFiles().map((f) => f.path)`);
  console.log(`${notes.length} notes:`, notes);
  if (notes.length === 0) throw new Error('Signed in and synced, but no notes were written');
  await o.openNote(notes[0]);
  await o.expect('Highlights');
  await o.screenshot('amazon-note');
};
