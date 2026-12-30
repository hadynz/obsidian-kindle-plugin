import cheerio, { Root } from 'cheerio';
import { remote, Session } from 'electron';

import { currentAmazonRegion } from '~/amazonRegion';
import { ee } from '~/eventEmitter';

export class NotebookError extends Error {}

const signIn = 'Amazon sign-in required. Sign in again and retry the sync.';
const unexpected = 'Amazon returned an unexpected Kindle notebook page. Sync stopped.';

export function requireNotebook(condition: boolean): void {
  if (!condition) throw new NotebookError(unexpected);
}

// Amazon supplies already escaped query values. Encoding a second time can return
// a successful but empty page. Only accept unreserved characters and %XX escapes.
export function cursor($: Root, field: string): string {
  const input = $('input.kp-notebook-' + field);
  const value = input.attr('value') ?? '';
  requireNotebook(
    input.length === 1 &&
      value.length <= 4096 &&
      !/[^a-z0-9._~-]/i.test(value.replace(/%[0-9a-f]{2}/gi, ''))
  );
  return value;
}

async function request(url: string): Promise<Root> {
  const electron = remote as { session: { fromPartition(name: string): Session } };
  const session = electron.session.fromPartition('persist:kindle-highlights');
  if (!session.fetch)
    throw new NotebookError('Update the Obsidian desktop installer to sync with Amazon.');
  const response = await session.fetch(url, {
    credentials: 'include',
    redirect: 'manual',
    cache: 'no-store',
  });
  if (response.status === 401 || (response.status >= 300 && response.status < 400)) {
    throw new NotebookError(signIn);
  }
  if (!response.ok)
    throw new NotebookError(
      `Amazon could not load the notebook (HTTP ${response.status}). Try again later.`
    );
  const dom = cheerio.load(await response.text());
  if (dom('input[type=password]').length) throw new NotebookError(signIn);
  return dom;
}

// Use the login window's cookie partition without opening a window per page.
// The renderer can't pass an AbortSignal across Electron's remote bridge.
export async function notebookPage(query = ''): Promise<Root> {
  let deadline: ReturnType<typeof setTimeout>;
  let cancel: () => void;
  try {
    const dom = await Promise.race([
      request(currentAmazonRegion().notebookUrl + query),
      new Promise<never>((_, reject) => {
        cancel = () => reject(new NotebookError('Sync cancelled.'));
        ee.on('syncCancelRequested', cancel);
        deadline = setTimeout(
          () =>
            reject(new NotebookError('Amazon took too long to respond. Try syncing again.')),
          30000
        );
      }),
    ]);
    requireNotebook(!!dom('#kp-notebook-check-validity').length === !query);
    return dom;
  } catch (error) {
    if (error instanceof NotebookError) throw error;
    throw new NotebookError(
      'Could not reach the Kindle notebook. Check your connection and try again.'
    );
  } finally {
    clearTimeout(deadline);
    ee.off('syncCancelRequested', cancel);
  }
}
