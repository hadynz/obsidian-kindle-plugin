import cheerio from 'cheerio';

import { assertNotebookPage } from './checkAmazonPage';

const NotebookUrl = 'https://read.amazon.com/notebook';

const page = (html: string, didNavigateUrl = NotebookUrl, httpStatus = 200) => ({
  dom: cheerio.load(html),
  didNavigateUrl,
  httpStatus,
});

describe('assertNotebookPage', () => {
  it.each([
    ['library', NotebookUrl],
    ['trailing slash', `${NotebookUrl}/`],
    ['a book', `${NotebookUrl}?asin=B01&contentLimitState=&token=`],
  ])('accepts the notebook page: %s', (_name, url) => {
    expect(() => assertNotebookPage(page('<div></div>', url), NotebookUrl)).not.toThrow();
  });

  it('accepts a page when the final url and status are unknown', () => {
    const unknown = { dom: cheerio.load(''), didNavigateUrl: null, httpStatus: null };
    expect(() => assertNotebookPage(unknown, NotebookUrl)).not.toThrow();
  });

  it('rejects a redirect to sign-in', () => {
    const signIn = page('', 'https://www.amazon.com/ap/signin?openid.return_to=x');
    expect(() => assertNotebookPage(signIn, NotebookUrl)).toThrow(/signed out/);
  });

  it('rejects another page on the same host', () => {
    const landing = page('', 'https://read.amazon.com/landing');
    expect(() => assertNotebookPage(landing, NotebookUrl)).toThrow(/signed out/);
  });

  it('rejects a sign-in form served at the notebook url', () => {
    const signIn = page('<form name="signIn"></form>');
    expect(() => assertNotebookPage(signIn, NotebookUrl)).toThrow(/signed out/);
  });

  it('rejects a CAPTCHA', () => {
    const captcha = page('<input id="captchacharacters">');
    expect(() => assertNotebookPage(captcha, NotebookUrl)).toThrow(/CAPTCHA/);
  });

  it.each([429, 503])('rejects HTTP %s', (status) => {
    expect(() => assertNotebookPage(page('', NotebookUrl, status), NotebookUrl)).toThrow(
      `HTTP ${status}`
    );
  });
});
