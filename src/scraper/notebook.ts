import { currentAmazonRegion } from '~/amazonRegion';
import { ee } from '~/eventEmitter';

import { parseHtml } from './parseHtml';
import { amazonSession } from './session';

export class NotebookError extends Error {
  constructor(message: string, readonly place = '') {
    super(message);
  }
}

// Only an explicit export restriction is safe to isolate to one book.
export class BookExportLimitError extends NotebookError {
  constructor(location?: string) {
    super(
      "a highlight exceeds Amazon's export limit.",
      location ? ` (Location ${location})` : ''
    );
  }

  get reason(): string {
    return `Amazon's export limit affected a highlight${this.place}. This book was left unchanged.`;
  }
}

const signIn = 'Amazon sign-in required. Sign in again and retry the sync.';
const unexpected = 'Amazon returned an unexpected Kindle notebook page.';

export function requireNotebook(condition: boolean): void {
  if (!condition) throw new NotebookError(unexpected);
}

const maxNotebookPages = 1000;

// Reject an incomplete result even if a broken endpoint keeps issuing fresh tokens.
export function checkNextPage(token: string, seen: Set<string>): void {
  if (!token) return;
  requireNotebook(!seen.has(token));
  if (seen.size + 1 >= maxNotebookPages) {
    throw new NotebookError('Amazon returned a continuation after 1,000 notebook pages.');
  }
  seen.add(token);
}

// Amazon supplies already escaped query values. Encoding a second time can return
// a successful but empty page. Only accept unreserved characters and %XX escapes.
export function cursor(dom: Document, field: string): string {
  const input = dom.querySelectorAll('input.kp-notebook-' + field);
  const value = input[0]?.getAttribute('value') ?? '';
  requireNotebook(
    input.length === 1 &&
      value.length <= 4096 &&
      !/[^a-z0-9._~-]/i.test(value.replace(/%[0-9a-f]{2}/gi, ''))
  );
  return value;
}

async function request(url: string): Promise<string> {
  const session = amazonSession();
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
  if (!response.ok || response.status === 206)
    throw new NotebookError(
      `Amazon could not load the notebook (HTTP ${response.status}). Try again later.`
    );
  return response.text();
}

// Both Kindle endpoints use the same login partition and cancellation deadline.
export async function kindleResponse(url: string): Promise<string> {
  let deadline: number | undefined;
  let cancel: (() => void) | undefined;
  try {
    return await Promise.race([
      request(url),
      new Promise<never>((_, reject) => {
        cancel = () => reject(new NotebookError('Sync cancelled.'));
        ee.on('syncCancelRequested', cancel);
        deadline = window.setTimeout(
          () =>
            reject(new NotebookError('Amazon took too long to respond. Try syncing again.')),
          30000
        );
      }),
    ]);
  } catch (error) {
    if (error instanceof NotebookError) throw error;
    throw new NotebookError(
      'Could not reach the Kindle notebook. Check your connection and try again.'
    );
  } finally {
    window.clearTimeout(deadline);
    if (cancel) ee.off('syncCancelRequested', cancel);
  }
}

export async function notebookPage(
  query = '',
  region = currentAmazonRegion()
): Promise<Document> {
  const dom = parseHtml(await kindleResponse(region.notebookUrl + query));
  if (dom.querySelector('#captchacharacters, form[action*="validateCaptcha"]')) {
    throw new NotebookError(
      'Amazon requires a CAPTCHA. Open the Kindle notebook and try again.'
    );
  }
  if (
    dom.querySelector('input[type=password], form[name="signIn"], #ap_email, #ap_password')
  ) {
    throw new NotebookError(signIn);
  }
  requireNotebook(!!dom.querySelector('#kp-notebook-check-validity') === !query);
  return dom;
}
