import type { TFile } from 'obsidian';

import type { HighlightLayout, KindleFile, KindleFrontmatter } from '~/models';
import { readFrontmatter, splitFrontmatter, writeFrontmatter } from '~/utils/frontmatter';

import { recoverLegacyProperties } from './legacyProperties';
import { frontMatterToBook } from './mappers';

const SyncingStateKey = 'kindle-sync';

function highlightLayout(data: Record<string, unknown>): HighlightLayout | undefined {
  const filename = data['kindle-highlightLayout'];
  const folder = data['kindle-highlightFolder'];
  if (filename === undefined && folder === undefined) return;
  // The stored folder is one component, never an arbitrary vault path.
  if (
    (filename !== 'book' && filename !== 'location') ||
    typeof folder !== 'string' ||
    !folder ||
    folder.startsWith('.') ||
    /[\\/:#^|[\]\r\n]/.test(folder) ||
    !data['kindle-tracking']
  )
    throw new Error('Invalid individual highlight properties.');
  return { filename, folder };
}

// Older plugin versions left a nested block alongside newer flat properties.
// Prefer the flat values, retaining the legacy ASIN if it is the only one.
export function toKindleFile(
  file: TFile,
  data: Record<string, unknown> | undefined
): KindleFile | undefined {
  if (!data) return;
  const nested = data[SyncingStateKey] as KindleFrontmatter | undefined;
  const flat = data['kindle-bookId'] != null || data['kindle-asin'] != null;
  if (!flat && !nested) return;

  const flatAsin = String(data['kindle-asin'] ?? '').trim();
  const nestedAsin = String(nested?.asin ?? '').trim();
  if (flatAsin && nestedAsin && flatAsin !== nestedAsin) {
    throw new Error(`Conflicting Kindle identities in ${file.path}`);
  }
  const bookId = data['kindle-bookId'] ?? nested?.bookId;
  const date = data['kindle-lastAnnotatedDate'] ?? nested?.lastAnnotatedDate;
  const frontmatter: KindleFrontmatter = {
    highlightLayout: highlightLayout(data),
    tracking: 'kindle-tracking' in data ? String(data['kindle-tracking']) : undefined,
    bookId: bookId == null ? undefined : String(bookId),
    asin: flatAsin || nestedAsin || undefined,
    title: String(data['kindle-title'] ?? nested?.title ?? ''),
    author: String(data['kindle-author'] ?? nested?.author ?? ''),
    lastAnnotatedDate:
      date instanceof Date ? date.toISOString().slice(0, 10) : (date as string),
    bookImageUrl: (data['kindle-bookImageUrl'] as string) ?? nested?.bookImageUrl,
    highlightsCount: (data['kindle-highlightsCount'] as number) ?? nested?.highlightsCount,
  };
  if (!frontmatter.asin && (!frontmatter.bookId || !frontmatter.title)) {
    throw new Error(`Incomplete Kindle identity in ${file.path}`);
  }
  return { file, frontmatter, book: frontMatterToBook(frontmatter) };
}

export function parseNote(file: TFile, text: string): KindleFile | undefined {
  if (!splitFrontmatter(text)?.yaml.includes('kindle-')) return;
  try {
    return toKindleFile(file, readFrontmatter(text).data);
  } catch {
    if (recoverLegacyProperties(text)) {
      throw new Error(
        `Damaged Kindle properties in ${file.path}. Back up your notes, run “Migrate properties to new format” from the command palette, then sync again.`
      );
    }
    throw new Error(`Could not read Kindle properties in ${file.path}`);
  }
}

// Only the Kindle fields supported by the legacy writer can be migrated.
// Never discard an unfamiliar property someone saved in the nested block.
const legacyFields = new Set([
  'bookId',
  'title',
  'author',
  'asin',
  'lastAnnotatedDate',
  'bookImageUrl',
  'highlightsCount',
]);

export function migrateProperties(file: TFile, text: string): string | undefined {
  if (!splitFrontmatter(text)?.yaml.includes(SyncingStateKey)) return;
  const recovered = recoverLegacyProperties(text);
  const { data, content }: ReturnType<typeof readFrontmatter> = recovered
    ? { data: { [SyncingStateKey]: recovered.properties }, content: recovered.content }
    : readFrontmatter(text);
  const nested = data[SyncingStateKey];
  if (nested === undefined) return;
  if (!nested || typeof nested !== 'object' || Array.isArray(nested))
    throw new Error('Invalid legacy Kindle properties.');

  // Reuse sync's identity validation, including its conflicting ASIN check.
  const note = toKindleFile(file, data);
  if (!note) throw new Error('Missing Kindle identity.');
  const legacy = nested as Partial<KindleFrontmatter>;
  if (legacy.bookId != null && String(legacy.bookId) !== note.frontmatter.bookId)
    throw new Error('Conflicting Kindle book IDs.');

  const flat = { ...data };
  delete flat[SyncingStateKey];
  for (const [key, value] of Object.entries(legacy)) {
    if (!legacyFields.has(key)) throw new Error('Unrecognized legacy Kindle property.');
    const field = 'kindle-' + key;
    if (value != null && flat[field] == null) flat[field] = value;
  }
  // As in toKindleFile, an empty flat ASIN must not hide a real legacy one.
  if (note.frontmatter.asin) flat['kindle-asin'] = note.frontmatter.asin;
  return writeFrontmatter(content, flat);
}
