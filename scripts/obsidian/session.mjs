import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

let file;
const amazon = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
const html = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
export function prepare(plugin) {
  file = path.join(plugin, 'data.json');
  fs.writeFileSync(
    file,
    JSON.stringify({
      isLoggedIn: true,
      appearance: {},
      includeBlockIds: false,
      lastSyncDate: html,
      lastSyncMode: 'kindle-html',
      lastSyncBySource: { amazon, 'kindle-html': html },
      amazonChecks: { check: { annotated: '2024-01-01', checked: '2024-02-01', empty: true } },
    })
  );
}
export default async (o) => {
  const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  const session =
    "const session=require('electron').remote.session.fromPartition('persist:kindle-highlights');";
  const cookie = () =>
    o.evaluate(
      session + "return (await session.cookies.get({name:'kindle-test-marker'})).length"
    );
  await o.evaluate(
    session +
      "await session.cookies.set({url:'https://example.invalid',name:'kindle-test-marker',value:'synthetic'})"
  );
  assert.equal(await cookie(), 1);
  await o.importClippings();
  await o.until('clippings date', () => read().lastSyncBySource['my-clippings']);
  const local = read().lastSyncBySource['my-clippings'];
  assert.equal(read().lastSyncBySource.amazon, amazon);
  assert.equal(read().lastSyncBySource['kindle-html'], html);
  await o.openSettings();
  await o.sleep(500);
  const settings = await o.settingsWindow();
  try {
    await o.settingsPage(settings, 'Sync');
    await o.until(
      'Amazon library timestamp',
      () => settings.evaluate("return document.body.innerText.includes('3 days ago')"),
      6
    );
    await settings.screenshot('before-signout');
    await settings.evaluate(
      "[...document.querySelectorAll('button')].find(b=>b.textContent==='Sign out').click()"
    );
    await o.until('signed out', () => read().isLoggedIn === false);
    await o.until(
      'Amazon account hidden',
      () =>
        settings.evaluate(
          "return ![...document.querySelectorAll('button')].some(b=>b.textContent==='Sign out'&&b.offsetWidth)"
        ),
      6
    );
    await settings.screenshot('after-signout');
    assert.equal(await cookie(), 0);
    assert.deepEqual(read().amazonChecks, {});
    assert.deepEqual(read().lastSyncBySource, { 'my-clippings': local, 'kindle-html': html });
    console.log(
      'PASS Local import preserved Amazon history, settings showed Amazon time, sign-out cleared the synthetic cookie and preserved both file dates.'
    );
  } finally {
    settings.close();
    await o.closeSettings();
  }
};
