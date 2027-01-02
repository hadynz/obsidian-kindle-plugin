import type { TFile } from 'obsidian';

import type { Book, BookMetadata } from '~/models';
import { readFrontmatter } from '~/utils/frontmatter';

import { MetadataOptions, metadataOptions } from './options';
import { addMetadata } from './properties';

const file = { path: 'Books/Note.md' } as TFile;
const book: Book = { title: 'Example', author: 'Writer', asin: 'B123', id: '12' };
const metadata: BookMetadata = {
  publisher: 'Publisher: two',
  pages: '1,203 pages',
  genres: ['Fantasy', 'Epic Fantasy', 'fantasy'],
  publicationYear: 2021,
  publicationDate: 'July 4, 2020',
  rating: 4.2,
};
const options: MetadataOptions = { ...metadataOptions(null), amazon: true };
const tags: MetadataOptions = { ...options, genreFormat: 'tags' };
const identity =
  'kindle-title: Example\nkindle-author: Writer\nkindle-asin: B123\nkindle-bookId: 12';
const note = (properties = '') =>
  '---\n' + identity + '\n' + properties + '\n---\n---\nMy notes';
const update = (text: string, settings = options) =>
  addMetadata(file, text, book, metadata, settings);

it('adds selected typed properties once without modifying body, comments or unrelated YAML', () => {
  const before =
    '\uFEFF' + note("# Keep\ncustom: 'mine'\nsummary: |+\n  one\n").replace(/\n/g, '\r\n');
  const after = update(before);
  expect(after.startsWith('\uFEFF---\r\n')).toBe(true);
  expect(after.endsWith(before.slice(6))).toBe(true);
  expect(after).not.toMatch(/[^\r]\n/);
  expect(readFrontmatter(after).data).toMatchObject({
    'kindle-genres': ['Fantasy', 'Epic Fantasy'],
    'kindle-rating': 4.2,
    'kindle-publicationYear': 2021,
    'kindle-publisher': 'Publisher: two',
    'kindle-pages': 1203,
  });
  expect(update(after)).toBe(after);
});

it('respects manually edited values even when empty and removes no disabled properties', () => {
  const before = note(
    "kindle-genres: []\nkindle-publisher: ''\nkindle-rating: 1\nkindle-pages: 6\nkindle-publicationYear:"
  );
  expect(update(before)).toBe(before);
  const text = note();
  expect(
    update(text, {
      ...options,
      fields: {
        rating: false,
        pages: false,
        genres: false,
        publisher: false,
        publicationYear: false,
      },
    })
  ).toBe(text);
  expect(addMetadata(file, text, book, undefined, options)).toBe(text);
});

it.each([
  'tags: [personal] # keep',
  'tags:\n  - personal # keep',
  'tags:\n  # keep\n  - personal',
  'tags: personal # keep',
  'tags: []',
  'tags: null # keep',
  'tags:',
])('merges new tags with %s once', (source) => {
  const after = update(note(source), tags);
  expect(readFrontmatter(after).data.tags).toEqual([
    'books/fantasy',
    'books/epic-fantasy',
    ...(source.includes('personal') ? ['personal'] : []),
  ]);
  if (source.includes('# keep')) expect(after).toContain('# keep');
  expect(update(after, tags)).toBe(after);
});

it('preserves existing tags and avoids duplicates regardless of case', () => {
  const text = note("tags: ['#Books/Fantasy', personal]");
  expect(readFrontmatter(update(text, tags)).data.tags).toEqual([
    'books/epic-fantasy',
    '#Books/Fantasy',
    'personal',
  ]);
  expect(readFrontmatter(update(note('tags: [1, 2]'), tags)).data.tags).toEqual([1, 2]);
});

it('uses safe Unicode link targets and skips paths, aliases, fragments and embeds', () => {
  const text = addMetadata(
    file,
    note(),
    book,
    {
      genres: [
        'Sci-Fi & Fantasy',
        '文学',
        '[[other]]',
        'file.md',
        '../Private',
        'A|B',
        'Book#heading',
        '![[A]]',
        'Other\n---',
        'C^block',
      ],
      publisher: '![[private]]',
    },
    { ...options, genreFormat: 'links' }
  );
  expect(readFrontmatter(text).data['kindle-genres']).toEqual([
    '[[Sci-Fi & Fantasy]]',
    '[[文学]]',
  ]);
  expect(text).not.toContain('private');
});

it('handles nested legacy notes without ASIN and ignores ambiguous numbers', () => {
  const before =
    '---\nkindle-sync:\n  bookId: 12\n  title: Example\n  author: Writer\n---\nNote';
  const after = addMetadata(
    file,
    before,
    { ...book, asin: undefined },
    { publicationYear: 2007, pages: '2-8', rating: 9 },
    options
  );
  expect(readFrontmatter(after).data).toEqual({
    ...readFrontmatter(before).data,
    'kindle-publicationYear': 2007,
  });
});

it.each([
  note().replace('B123', 'other'),
  note().replace('Example', 'other'),
  note().replace('Writer', 'other'),
  note().replace('12', '13'),
  note('tags: [broken'),
  'Unrelated',
])('rejects changed or damaged notes (%#)', (before) => {
  expect(() => update(before)).toThrow();
});

it('never treats a second tags list in the body as editable frontmatter', () => {
  const before = note('tags:\n  - personal') + '\ntags: [not-frontmatter]';
  const after = update(before, tags);
  expect(after.endsWith('\ntags: [not-frontmatter]')).toBe(true);
  expect(readFrontmatter(after).data.tags).toContain('books/fantasy');
});

it('never makes disabled providers visible in notes', () => {
  const appleOnly = readFrontmatter(update(note(), metadataOptions(null))).data;
  expect(appleOnly['kindle-rating']).toBe(4.2);
  expect(appleOnly).not.toHaveProperty('kindle-pages');
  expect(appleOnly).not.toHaveProperty('kindle-publisher');
  expect(update(note(), metadataOptions({ downloadBookMetadata: false }))).toBe(note());
});

it('adds genre tags to a note with no prior tags', () => {
  const after = update(note(), tags);
  expect(readFrontmatter(after).data.tags).toEqual(['books/fantasy', 'books/epic-fantasy']);
  expect(update(after, tags)).toBe(after);
});

it('refuses to edit the target of a YAML alias used as tags', () => {
  expect(() => update(note('personal: &saved [one]\ntags: *saved'), tags)).toThrow();
});
