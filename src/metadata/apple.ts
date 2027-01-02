import { requestUrl } from 'obsidian';

import type { AmazonAccountRegion, Book, BookMetadata } from '~/models';
import { parseHtml } from '~/scraper/parseHtml';

import { bestMatch, mainTitle } from './matching';

const storefront: Record<AmazonAccountRegion, string> = {
  global: 'us',
  india: 'in',
  japan: 'jp',
  spain: 'es',
  germany: 'de',
  italy: 'it',
  UK: 'gb',
  france: 'fr',
  netherlands: 'nl',
  poland: 'pl',
  canada: 'ca',
};

type Item = Record<string, unknown>;
const isObject = (value: unknown): value is Item =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

function description(html: string): string {
  const { body } = parseHtml(html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n\n'));
  body.querySelectorAll('script, style').forEach((element) => element.remove());
  return (body.textContent ?? '')
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .replace(/[\\[\]<>_*|`]/g, '\\$&')
    .replace(/^([#~+-])/gm, '\\$1');
}

function metadata(item: Item): BookMetadata {
  const result: BookMetadata = {};
  const genres = Array.isArray(item.genres)
    ? item.genres.map(text).filter((g) => g && g !== 'Books' && !/[\r\n[\]<>|]/.test(g))
    : [];
  if (genres.length) result.genres = [...new Set(genres)];
  const { averageUserRating, userRatingCount } = item;
  if (
    typeof averageUserRating === 'number' &&
    averageUserRating >= 1 &&
    averageUserRating <= 5
  )
    result.rating = averageUserRating;
  if (
    typeof userRatingCount === 'number' &&
    Number.isSafeInteger(userRatingCount) &&
    userRatingCount >= 0
  )
    result.ratingCount = userRatingCount;
  const date = /^(\d{4})-\d{2}-\d{2}(?:T|$)/.exec(text(item.releaseDate));
  if (date) result.publicationYear = Number(date[1]);
  const url = text(item.trackViewUrl);
  if (/^https:\/\/books\.apple\.com\/[^\s<>[\]()]+$/.test(url)) result.appleBooksUrl = url;
  const html = text(item.description);
  const plain = html && description(html);
  if (plain) result.description = plain;
  return result;
}

function parseResponse(data: unknown, book: Book): BookMetadata | undefined {
  if (!isObject(data) || !Array.isArray(data.results)) throw new Error('Invalid response.');
  const candidates = data.results.flatMap((item: unknown) => {
    if (!isObject(item)) throw new Error('Invalid result.');
    const title = text(item.trackName);
    const author = text(item.artistName);
    if (item.kind !== 'ebook' || !title || !author || !Number.isSafeInteger(item.trackId))
      return [];
    return [{ title, author, item }];
  });
  const match = bestMatch(book, candidates);
  if (!match) return;
  const result = metadata(match.item);
  return Object.keys(result).length ? result : undefined;
}

export async function appleBooks(
  book: Book,
  region: AmazonAccountRegion
): Promise<BookMetadata | undefined> {
  const title = mainTitle(book.title);
  const term = [title, book.author.trim()].filter(Boolean).join(' ');
  // Notebook substitutes the ASIN for a missing title.
  if (!title || (book.asin && term.toUpperCase().includes(book.asin.toUpperCase()))) return;

  const query = new URLSearchParams({
    term,
    media: 'ebook',
    entity: 'ebook',
    limit: '10',
    country: storefront[region],
  });
  let timer: number | undefined;
  try {
    const response = await Promise.race([
      requestUrl({ url: 'https://itunes.apple.com/search?' + query.toString(), throw: false }),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error('Timeout.')), 20000);
      }),
    ]);
    if (response.status !== 200 || response.arrayBuffer.byteLength > 2 * 1024 * 1024)
      throw new Error('Invalid response.');
    return parseResponse(response.json, book);
  } catch {
    // Network errors may contain a URL, including the title and author.
    throw new Error('Apple Books lookup failed.');
  } finally {
    window.clearTimeout(timer);
  }
}
