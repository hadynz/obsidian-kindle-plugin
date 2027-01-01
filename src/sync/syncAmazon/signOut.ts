import { ee } from '~/eventEmitter';
import { amazonSession } from '~/scraper/session';
import { settingsStore } from '~/store';
import { syncCancellation } from '~/sync/syncCancellation';

export async function signOut(): Promise<boolean> {
  // Prevent a login or notebook request racing the storage clear.
  if (syncCancellation.isActive) return false;
  syncCancellation.start('amazon');
  try {
    ee.emit('startLogout');
    await amazonSession().clearStorageData();
  } catch {
    ee.emit('logoutFailure');
    return false;
  } finally {
    syncCancellation.reset();
  }

  settingsStore.actions.logout();
  ee.emit('logoutSuccess');
  return true;
}
