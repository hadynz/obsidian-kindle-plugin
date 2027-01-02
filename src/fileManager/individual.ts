import { normalizePath, stringifyYaml, TFile, TFolder, Vault } from 'obsidian';

import type { Book, Highlight, HighlightLayout } from '~/models';
import {
  bookLink,
  highlightsBase,
  highlightStem,
  individualRenderer,
} from '~/rendering/individual';
import type { ImportSettings } from '~/sync/importSettings';
import { readFrontmatter } from '~/utils/frontmatter';

export async function ensureFolder(vault: Vault, path: string): Promise<void> {
  const item = vault.getAbstractFileByPath(path);
  if (!item) await vault.createFolder(path);
  else if (!(item instanceof TFolder)) throw new Error('Expected a folder at ' + path + '.');
}

function baseContent(legacy = false): string {
  return stringifyYaml({
    filters: {
      and: [
        'file.ext == "md"',
        'file.hasProperty("kindle-highlightId")',
        legacy
          ? 'note.book == this.file.asLink()'
          : 'this.file.ext == "base" || note.book == this.file.asLink()',
      ],
    },
    formulas: { Passage: 'file.asLink(note.passage)' },
    properties: {
      'note.location': { displayName: 'Loc.' },
      'note.tags': { displayName: 'Tags' },
    },
    views: [
      {
        type: 'table',
        name: 'Reading order',
        rowHeight: 'medium',
        order: ['note.location', 'formula.Passage', 'note.tags'],
        columnSize: { 'note.location': 80, 'formula.Passage': 350, 'note.tags': 150 },
        sort: [{ property: 'note.location', direction: 'ASC' }],
      },
    ],
  });
}

// Upgrade only the exact original generated file. Readers own their views.
export async function upgradeHighlightsBase(vault: Vault, destination: string): Promise<void> {
  const file = vault.getFileByPath(normalizePath(destination + '/' + highlightsBase));
  if (!file) return;
  const original = await vault.cachedRead(file);
  if (original.replace(/\r\n/g, '\n') !== baseContent(true)) return;
  await vault.process(file, (current) => (current === original ? baseContent() : current));
}

export function validateLinkPath(path: string): void {
  if (/[#^|[\]\r\n]/.test(path) || path.split('/').some((part) => part.startsWith('.'))) {
    throw new Error('Choose a folder and book name that Obsidian can link to.');
  }
}

// Only create missing files. A cancelled run may already have saved some of
// these passages but never reached the book write that commits the ID list.
export async function writeHighlights(
  vault: Vault,
  path: string,
  layout: HighlightLayout,
  book: Book,
  rows: Highlight[],
  settings: ImportSettings,
  cancelled: () => boolean
): Promise<void> {
  validateLinkPath(path);
  // A direct resync can target a book outside today's destination.
  const directory = path.slice(0, path.lastIndexOf('/') + 1);
  const prefix = layout.inBooks ? directory.replace(/(^|\/)Books\/$/, '$1') : directory;
  const base = normalizePath(prefix + highlightsBase);
  const existing = vault.getAbstractFileByPath(base);
  if (!existing) await vault.create(base, baseContent());
  else if (
    !(existing instanceof TFile) ||
    !(await vault.read(existing)).includes('kindle-highlightId')
  )
    throw new Error('A different file already uses ' + base + '. Rename it and try again.');

  if (!rows.length) return;
  const parent = normalizePath(prefix + 'Highlights');
  const folder = normalizePath(parent + '/' + layout.folder);
  for (const dir of [parent, folder]) {
    if (cancelled()) return;
    await ensureFolder(vault, dir);
  }

  const renderNote = individualRenderer(settings);
  const saved = new Set<string>();
  const suffixes = new Map<string, number>();
  for (const row of rows) {
    // A retry may supply two passages at the same position in a different order.
    if (saved.has(row.id)) continue;
    const stem = highlightStem(row, book.title, layout.filename, settings.appearance.cleanup);
    for (let n = suffixes.get(stem) ?? 1; ; n++) {
      if (cancelled()) return;
      const target = folder + '/' + stem + (n > 1 ? ' (' + String(n) + ')' : '') + '.md';
      const file = vault.getAbstractFileByPath(target);
      if (file) {
        if (!(file instanceof TFile)) continue;
        const { data } = readFrontmatter(await vault.read(file));
        if (data.book !== bookLink(path)) continue;
        const id = data['kindle-highlightId'];
        if (typeof id === 'string') saved.add(id);
        if (id !== row.id) continue;
      } else {
        await vault.create(target, renderNote(book, path, row));
      }
      suffixes.set(stem, n + 1);
      break;
    }
  }
}
