// The default steps: every screen that works without an Amazon login. Copy this file to try
// something else, and pass the copy to run.mjs. What `o` offers is described in run.mjs.
export default async (o) => {
  await o.openSettings();
  await o.screenshot('settings', 'Settings');

  await o.command('kindle-sync');
  await o.expect('Choose a sync method');
  await o.screenshot('sync-window');

  await o.importClippings();
  await o.expect('Sync complete');
  await o.screenshot('after-import');
  await o.closeModals();

  const notes = await o.evaluate(`return app.vault.getMarkdownFiles().map((f) => f.path)`);
  console.log('notes:', notes);
  await o.openNote(notes[0]);
  await o.expect('Highlights');
  await o.screenshot('note');
};
