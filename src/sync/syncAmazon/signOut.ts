import { ee } from '~/eventEmitter';
import { amazonSession } from '~/scraper/session';
import { settingsStore } from '~/store';
import { syncCancellation } from '~/sync/syncCancellation';

export async function signOut(): Promise<boolean> {
  // Prevent a login or notebook request racing the storage clear.
  if (syncCancellation.isActive || syncCancellation.isClosed) return false;
  const task = syncCancellation.start('amazon');
  try {
    ee.emit('startLogout');
    await amazonSession().clearStorageData();
    if (task.cancelled()) return false;
  } catch {
    ee.emit('logoutFailure');
    return false;
  } finally {
    task.finish();
  }

  settingsStore.actions.logout();
  ee.emit('logoutSuccess');
  return true;
}
