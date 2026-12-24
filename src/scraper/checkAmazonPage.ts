import type { Root } from 'cheerio';

/**
 * Amazon answered with something other than the Kindle notebook (signed out, CAPTCHA, throttled).
 * The next request would most likely get the same answer, so this should stop the whole sync.
 */
export class UnexpectedAmazonPageError extends Error {
  readonly isUnexpectedAmazonPage = true;
}

type LoadedPage = {
  dom: Root;
  didNavigateUrl: string | null;
  httpStatus: number | null;
};

const stripTrailingSlash = (path: string): string => path.replace(/\/+$/, '');

const isNotebookUrl = (url: string, notebookUrl: string): boolean => {
  const actual = new URL(url);
  const expected = new URL(notebookUrl);
  return (
    actual.hostname === expected.hostname &&
    stripTrailingSlash(actual.pathname) === stripTrailingSlash(expected.pathname)
  );
};

/**
 * A page that isn't the notebook parses as "no books" or "0 highlights", which is
 * indistinguishable from a genuine empty result once it has been parsed. Without this check, a
 * book would be stamped as checked even though its highlights were never actually read.
 */
export const assertNotebookPage = (page: LoadedPage, notebookUrl: string): void => {
  const { dom: $, didNavigateUrl, httpStatus } = page;

  if ($('#captchacharacters, form[action*="validateCaptcha"]').length > 0) {
    throw new UnexpectedAmazonPageError(
      'Amazon is asking for a CAPTCHA. Sync stopped; wait a while before trying again'
    );
  }

  if (httpStatus != null && httpStatus >= 400) {
    throw new UnexpectedAmazonPageError(
      `Amazon returned an error (HTTP ${httpStatus}). Sync stopped; wait a while before trying again`
    );
  }

  const isSignInPage = $('form[name="signIn"], #ap_email, #ap_password').length > 0;
  const isElsewhere = didNavigateUrl != null && !isNotebookUrl(didNavigateUrl, notebookUrl);

  if (isSignInPage || isElsewhere) {
    throw new UnexpectedAmazonPageError(
      'Amazon did not return your Kindle notebook, you may have been signed out. Sync stopped; start it again to sign in'
    );
  }
};
