import type { App } from 'obsidian';

const legacyPathKey = 'obsidian-kindle-plugin:clippingsPath';
const handleKey = 'obsidian-kindle-plugin:clippingsHandle';
const storeName = 'files';

// IndexedDB can persist a file handle without copying its contents. Obsidian's
// vault-local storage holds only a random lookup key, never the file path.
async function access(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest
): Promise<unknown> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('obsidian-kindle-plugin:clippings', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const request = action(tx.objectStore(storeName));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export type ClippingsHandle = Pick<FileSystemFileHandle, 'kind' | 'name' | 'getFile'> & {
  queryPermission(options: { mode: 'read' }): Promise<PermissionState>;
  requestPermission(options: { mode: 'read' }): Promise<PermissionState>;
};

function validHandle(value: unknown): value is ClippingsHandle {
  const handle = value as Partial<ClippingsHandle> | undefined;
  return (
    handle?.kind === 'file' &&
    typeof handle.name === 'string' &&
    /\.txt$/i.test(handle.name) &&
    typeof handle.getFile === 'function' &&
    typeof handle.queryPermission === 'function' &&
    typeof handle.requestPermission === 'function'
  );
}

export class LocalClippingsFile {
  private key?: string;
  private saving = Promise.resolve();

  constructor(private app: Pick<App, 'loadLocalStorage' | 'saveLocalStorage'>) {}

  async load(enabled: boolean): Promise<ClippingsHandle | undefined> {
    try {
      // A previously saved absolute path cannot grant permission. Ask once
      // through the picker when the reader next imports.
      if (this.app.loadLocalStorage(legacyPathKey) != null)
        this.app.saveLocalStorage(legacyPathKey, null);
      const key: unknown = this.app.loadLocalStorage(handleKey);
      if (typeof key !== 'string' || !key) return;
      this.key = key;
      if (enabled) {
        const value = await access('readonly', (store) => store.get(key));
        if (validHandle(value)) return value;
      }
      await this.save();
    } catch {
      // Local storage can be unavailable. Never block plugin startup.
      console.warn('Kindle: Could not restore the saved My Clippings file.');
    }
  }

  save(file?: ClippingsHandle): Promise<void> {
    // A Forget click while the first write is pending must win.
    this.saving = this.saving
      .then(async () => {
        if (file) {
          const key = this.key ?? crypto.randomUUID();
          await access('readwrite', (store) => store.put(file, key));
          this.app.saveLocalStorage(handleKey, key);
          this.key = key;
        } else if (this.key) {
          const key = this.key;
          this.app.saveLocalStorage(handleKey, null);
          this.key = undefined;
          await access('readwrite', (store) => store.delete(key));
        }
      })
      .catch(() => {
        // The selected file is still usable during this session.
        console.warn('Kindle: Could not update the saved My Clippings file.');
      });
    return this.saving;
  }
}
