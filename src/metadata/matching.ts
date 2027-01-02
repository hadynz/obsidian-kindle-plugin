import type { Book } from '~/models';
import { parseAuthors } from '~/utils/parseAuthor';

type Credit = Pick<Book, 'title' | 'author'>;

// Keep the full title for volume and derivative checks, but leave subtitles,
// series and edition labels out of the search term and word comparisons.
export const mainTitle = (title: string): string =>
  title
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .split(/:| - /)[0]
    .replace(/\s+/g, ' ')
    .trim();

const normalize = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/(\p{Script=Latin})\p{M}+/gu, '$1')
    .normalize('NFC')
    .replace(/ß/g, 'ss')
    .replace(/['’´]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();

function words(title: string): Set<string> {
  return new Set(
    normalize(mainTitle(title))
      .split(' ')
      .filter((word) => word && !/^(?:the|a|an|and|of)$/.test(word))
  );
}

const derivatives = (title: string) =>
  normalize(title).match(
    /\b(?:summary|summaries|analysis|study|guide|workbook|sparknotes|cliffsnotes)\b/g
  ) ?? [];
const volume = (title: string) =>
  /(?:\b(?:book|part|vol(?:ume)?\.?)\s*|#)(\d+|[ivx]+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i
    .exec(title)?.[1]
    .toLowerCase();

function surnames(author: string): string[] {
  return parseAuthors(author.replace(/ & /g, ' and '))
    .map((a) => normalize(a.lastName ?? '').replace(/ /g, ''))
    .filter(Boolean);
}

// re:read weights the title's word overlap at 65% and matching surnames
// at 35%. Reject uncertain matches before scoring rather than guessing.
function score(book: Credit, candidate: Credit): number {
  const allowed = new Set(derivatives(book.title));
  if (derivatives(candidate.title).some((word) => !allowed.has(word))) return 0;
  const expected = volume(book.title);
  const actual = volume(candidate.title);
  if (expected && actual && expected !== actual) return 0;

  const wanted = words(book.title);
  const found = words(candidate.title);
  // Some series use just a trailing number, without a 'book' or 'part' label.
  const numbers = (tokens: Set<string>) =>
    [...tokens].filter((token) => /^\d+$/.test(token)).join(' ');
  if (numbers(wanted) !== numbers(found)) return 0;
  const shared = [...wanted].filter((word) => found.has(word)).length;
  if (!shared) return 0;
  const similarity = shared / (wanted.size + found.size - shared);
  // A single shared word cannot distinguish a short title from its sequel.
  if (shared === 1 && similarity !== 1) return 0;
  if (!book.author.trim()) return similarity;

  const authors = surnames(candidate.author);
  return surnames(book.author).some((author) => authors.includes(author))
    ? similarity * 0.65 + 0.35
    : 0;
}

export function bestMatch<T extends Credit>(book: Credit, results: T[]): T | undefined {
  const matches = results
    .map((item) => ({ item, score: score(book, item) }))
    .filter((match) => match.score >= 0.6)
    .sort((a, b) => b.score - a.score);
  const best = matches[0];
  if (!best) return;
  const tied = matches.filter((match) => match.score === best.score);
  const exact = tied.filter(({ item }) => normalize(item.title) === normalize(book.title));
  const choices = exact.length ? exact : tied;
  const first = choices[0].item;
  // Results are not ordered by confidence. Only break ties between editions
  // with the same title and author, never between different works.
  if (
    choices.every(
      ({ item }) =>
        normalize(item.title) === normalize(first.title) &&
        normalize(item.author) === normalize(first.author)
    )
  )
    return first;
}
