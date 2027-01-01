import type { Book, readMyClippingsFile } from '@hadynz/kindle-clippings';

import { authorKey } from '~/utils/bookIdentity';

type Rows = ReturnType<typeof readMyClippingsFile>;

// Group by title and normalized author before deduplicating ranges.
export function groupClippings(
  rows: Rows,
  onGroup?: (book: Book, first: Rows[number]) => void
): Book[] {
  const groups = new Map<string, Rows>();
  for (const row of rows) {
    const key = JSON.stringify([row.title, authorKey(row.authors)]);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return Array.from(groups.values()).flatMap((group) => {
    const books = groupBook(group);
    for (const book of books) onGroup?.(book, group[0]);
    return books;
  });
}

type Annotation = Book['annotations'][number];

// Preserve the original parser's last-edit-wins substring rule within
// a location and type. Never compare passages at unrelated locations.
function passages(rows: Rows): Annotation[] {
  const kept = new Map<string, string[]>();
  const result: Annotation[] = [];
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    if (row.type === 'NOTE' || row.location?.from == null) continue;
    const key = row.type + '/' + String(row.location.from);
    const texts = kept.get(key) ?? [];
    if (texts.some((text) => text.includes(row.content) || row.content.includes(text)))
      continue;
    texts.push(row.content);
    kept.set(key, texts);
    if (row.content)
      result.push({
        type: row.type,
        content: row.content,
        page: row.page,
        location: row.location,
        createdDate: row.dateOfCreation,
      });
  }
  return result.reverse();
}

// Sweep the note positions once. Count every overlapping passage, even
// those which have a note already. Only an unambiguous match may be paired.
function noteTargets(rows: Rows, annotations: Annotation[]): Map<number, Annotation> {
  const positions = rows
    .flatMap((row) =>
      row.type === 'NOTE' && row.location?.from != null ? [row.location.from] : []
    )
    .sort((a, b) => a - b);
  const targets = new Map<number, Annotation>();
  if (!positions.length) return targets;
  const starts = annotations
    .filter(
      (a): a is Annotation & { location: { from: number; to: number } } =>
        (a.type === 'HIGHLIGHT' || a.type === 'UNKNOWN') &&
        a.location?.from != null &&
        a.location.to != null &&
        a.location.from <= a.location.to
    )
    .sort((a, b) => a.location.from - b.location.from);
  const ends = [...starts].sort((a, b) => a.location.to - b.location.to);
  const active = new Set<Annotation>();
  let first = 0,
    last = 0;
  for (const position of positions) {
    while (first < starts.length && starts[first].location.from <= position)
      active.add(starts[first++]);
    while (last < ends.length && ends[last].location.to < position)
      active.delete(ends[last++]);
    if (active.size === 1) for (const target of active) targets.set(position, target);
  }
  return targets;
}

function groupBook(rows: Rows): Book[] {
  const annotations = passages(rows);
  const targets = noteTargets(rows, annotations);
  const first = rows.find((row) => row.type !== 'NOTE' && row.location?.from != null);
  let book: Book | undefined = first && {
    title: first.title,
    author: first.authors,
    annotations,
  };
  const seen = new Set<string>();
  for (const row of rows) {
    if (!row.content || row.type === 'BOOKMARK') continue;
    if (row.type !== 'NOTE' && row.location?.from != null) continue;
    const key = JSON.stringify([row.type, row.location?.from, row.page?.from, row.content]);
    if (seen.has(key)) continue;
    seen.add(key);

    if (!book) {
      book = { title: row.title, author: row.authors, annotations: [] };
    }
    if (row.type !== 'NOTE') {
      book.annotations.push({
        type: row.type,
        content: row.content,
        page: row.page,
        createdDate: row.dateOfCreation,
      });
      continue;
    }
    const start = row.location?.from;
    const target = start == null ? undefined : targets.get(start);
    if (target && !target.note) {
      target.note = row.content;
    } else {
      book.annotations.push({
        type: 'NOTE',
        content: '',
        note: row.content,
        location: row.location,
        page: row.page,
        createdDate: row.dateOfCreation,
      });
    }
  }
  return book ? [book] : [];
}
