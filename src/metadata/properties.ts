import { stringifyYaml, TFile } from 'obsidian';

import { toKindleFile } from '~/fileManager/properties';
import type { Book, BookMetadata } from '~/models';
import { readFrontmatter } from '~/utils/frontmatter';

import { available, MetadataField, MetadataOptions } from './options';

type Properties = Record<string, unknown>;
type Additions = Properties & { tags?: string[] };

// Treat catalogue values as text, never as Markdown, paths or link targets
// with an alias, subpath or extension supplied by the provider.
function label(value: string): boolean {
  return !!value && value.length <= 200 && !/[\p{Cc}\p{Cf}[\]<>]/u.test(value);
}

function genresOf(values: string[], format: MetadataOptions['genreFormat']): string[] {
  const unique = new Map<string, string>();
  for (const value of values) {
    const name = value.trim().normalize('NFC');
    if (!label(name)) continue;
    let genre = name;
    if (format === 'tags') {
      const slug = name
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
        .replace(/^-|-$/g, '');
      if (!slug) continue;
      genre = 'books/' + slug;
    } else if (format === 'links') {
      if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} &’'(),-]*$/u.test(name)) continue;
      genre = '[[' + name + ']]';
    }
    const key = genre.toLowerCase();
    if (!unique.has(key)) unique.set(key, genre);
  }
  return [...unique.values()];
}

export function missingProperties(
  data: Properties,
  metadata: BookMetadata,
  options: MetadataOptions
): Additions {
  const selected = (field: MetadataField) =>
    options.fields[field] && available(field, options);
  const additions: Additions = {};
  const { rating, publisher, pages, publicationYear: year } = metadata;
  if (
    selected('publicationYear') &&
    year != null &&
    Number.isInteger(year) &&
    year >= 1000 &&
    year <= 9999
  )
    additions['kindle-publicationYear'] = year;
  if (selected('rating') && typeof rating === 'number' && rating >= 1 && rating <= 5)
    additions['kindle-rating'] = rating;
  if (selected('publisher') && publisher && label(publisher.trim()))
    additions['kindle-publisher'] = publisher.trim();
  if (selected('pages') && pages) {
    const parts = /^(\d{1,3}(?:[, .]\d{3})+|\d+)(?:\s+pages?)?$/i.exec(
      pages.trim().replace(/\s/g, ' ')
    );
    const count = Number(parts?.[1].replace(/\D/g, ''));
    if (count > 0 && Number.isSafeInteger(count)) additions['kindle-pages'] = count;
  }
  if (selected('genres') && metadata.genres?.length) {
    const genres = genresOf(metadata.genres, options.genreFormat);
    if (genres.length)
      additions[options.genreFormat === 'tags' ? 'tags' : 'kindle-genres'] = genres;
  }
  for (const key of Object.keys(additions)) {
    if (key !== 'tags' && key in data) delete additions[key];
  }
  return additions;
}

// Insert only our tags, keeping the reader's tags, comments and indentation.
// The caller validates the parsed result before allowing the vault to save it.
function insertTags(text: string, tags: string[], existing: unknown, eol: string): string {
  const list = tags.join(', ');
  if (Array.isArray(existing)) {
    if (/^tags:[ \t]*\[/m.test(text)) {
      return text.replace(/^(tags:[ \t]*\[)/m, '$1' + list + (existing.length ? ', ' : ''));
    }
    return text.replace(
      /^(tags:[^\n]*\n(?:[ \t]*(?:#[^\n]*)?\r?\n)*)( *)-/m,
      (_match, head: string, spaces: string) =>
        head + tags.map((tag) => spaces + '- ' + tag + eol).join('') + spaces + '-'
    );
  }
  if (existing == null)
    return text.replace(
      /^tags:[ \t]*(?:null|~)?[ \t]*(#.*)?$/m,
      (_match, comment?: string) => 'tags: [' + list + ']' + (comment ? ' ' + comment : '')
    );
  return text.replace(
    /^tags:[ \t]*/m,
    'tags:' + eol + '  - ' + tags.join(eol + '  - ') + eol + '  - '
  );
}

export function addMetadata(
  file: TFile,
  text: string,
  expected: Book,
  metadata: BookMetadata | null | undefined,
  options: MetadataOptions
): string {
  if (!metadata) return text;
  const { data, content } = readFrontmatter(text);
  const book = toKindleFile(file, data)?.book;
  if (
    !book ||
    book.asin !== expected.asin ||
    book.id !== expected.id ||
    book.title !== expected.title ||
    book.author !== expected.author
  )
    throw new Error('The book changed during metadata sync.');

  const additions = missingProperties(data, metadata, options);
  const newline = text[text.indexOf('\n') - 1] === '\r' ? '\r\n' : '\n';
  let next = text.slice(0, text.length - content.length);
  if (additions.tags && 'tags' in data) {
    const existing = data.tags;
    const prior = Array.isArray(existing) ? existing : existing == null ? [] : [existing];
    if (prior.every((v): v is string => typeof v === 'string')) {
      const taken = new Set(prior.map((tag) => tag.replace(/^#/, '').toLowerCase()));
      const missing = additions.tags.filter((tag) => !taken.has(tag));
      if (missing.length) {
        const updated = insertTags(next, missing, existing, newline);
        if (updated === next) throw new Error('Unsupported tag list.');
        next = updated;
        data.tags = [...missing, ...prior];
      }
    }
    delete additions.tags;
  }
  if (Object.keys(additions).length) {
    const yaml = stringifyYaml(additions).replace(/\n/g, newline);
    next = next.replace(/^\uFEFF?---[ \t]*\r?\n/, (opening) => opening + yaml);
  }
  next += content;
  if (next === text) return text;

  // Reject ambiguous shapes, including aliased tags or a flow-style root,
  // instead of rewriting unrelated YAML or the Markdown body.
  const result = readFrontmatter(next);
  if (
    result.content !== content ||
    JSON.stringify(result.data) !== JSON.stringify({ ...additions, ...data })
  )
    throw new Error('Could not safely add metadata to this note.');
  return next;
}
