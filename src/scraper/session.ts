import { remote } from 'electron';

// Keep this partition stable across upgrades. Login, metadata, notebook
// requests and sign-out must all see the same isolated browser storage.
export const amazonPartition = 'persist:kindle-highlights';

export function amazonSession(): Electron.Session {
  return remote.session.fromPartition(amazonPartition);
}
