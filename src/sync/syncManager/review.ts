import { get } from 'svelte/store';

import type FileManager from '~/fileManager';
import { damagedProperties } from '~/fileManager/recovery';
import type { KindleFile } from '~/models';
import { settingsStore } from '~/store';
import { syncCancellation } from '~/sync/syncCancellation';
import { sourceKey } from '~/utils/bookIdentity';

import { DiffManager } from '../diffManager';
import type { Destination } from '../outcomes';

import type { PendingMatch, SavedMatch } from './matches';

export type Comparison = {
  candidate: KindleFile;
  path: string;
  count: number;
  added: number;
  commit: () => Promise<void>;
};

export type Choice = {
  match: PendingMatch;
  remember: boolean;
  target?: Comparison; // Only Keep separate has no target.
};

export type Outcome = {
  match: PendingMatch;
  added: number;
  error?: string;
  destination?: Destination;
};

function checkFolder(match: PendingMatch) {
  if (get(settingsStore).highlightsFolder !== match.folder)
    throw new Error('The highlights folder changed. Sync again.');
}

function checkEdition(match: PendingMatch, candidate: KindleFile) {
  const { book, folder } = match;
  if (!book.asin) return;
  const target = sourceKey(candidate.book);
  if (
    (candidate.book.asin && candidate.book.asin !== book.asin) ||
    get(settingsStore).bookMatches.some(
      (r) =>
        r.folder === folder &&
        r.target === target &&
        r.source.startsWith('asin:') &&
        r.source !== sourceKey(book)
    )
  )
    throw new Error('This note belongs to another Amazon edition.');
}

// Keep the preview's identity and original text until confirmation. Use the
// same diff and conditional writer as sync, including for local tracking.
export async function compare(
  files: FileManager,
  match: PendingMatch,
  candidate: KindleFile
): Promise<Comparison> {
  const { book, highlights } = match;
  checkFolder(match);
  if (candidate.damaged) throw damagedProperties(candidate.file);
  checkEdition(match, candidate);
  const path = candidate.file.path;
  const note = { ...candidate, book: book.asin ? book : candidate.book };
  const manager = await DiffManager.create(files, note);
  const additions = manager.diff(highlights, !book.asin);
  return {
    candidate,
    path,
    count: note.frontmatter.highlightsCount ?? manager.importedCount(),
    added: additions.length,
    commit: async () => {
      checkFolder(match);
      checkEdition(match, candidate);
      if (
        candidate.file.path !== path ||
        !files.unchanged(note, await files.readFile({ ...note }))
      )
        throw new Error('The note changed after preview. Review it again.');
      // Keep the selected note's original identity, including on a one-time
      // import. New passages can still link to the incoming Amazon edition.
      if (additions.length) await manager.applyDiffs(candidate.book, highlights, additions);
    },
  };
}

export async function applyChoices(
  files: FileManager,
  choices: Choice[],
  create: (match: PendingMatch) => Promise<string>
): Promise<Outcome[]> {
  if (!choices.length) return [];
  if (syncCancellation.isActive) throw new Error('Wait for the current sync to finish.');
  const task = syncCancellation.start(
    choices[0].match.mode ?? (choices[0].match.book.asin ? 'amazon' : 'my-clippings')
  );
  const results: Outcome[] = [];
  try {
    const notes = await files.scanForSync();
    const used = new Set<string>();
    for (const { match, target, remember } of choices) {
      if (task.cancelled()) break;
      const { folder, book, highlights } = match;
      try {
        checkFolder(match);
        let path: string;
        let identity: string;
        // Another import may have created this book while the review was deferred.
        if (
          notes.some(
            (note) =>
              sourceKey(note.book) === sourceKey(book) &&
              !match.candidates.some((candidate) => candidate.file === note.file)
          )
        )
          throw new Error('This book appeared in the library after sync. Sync again.');
        if (target) {
          if (
            !match.candidates.includes(target.candidate) ||
            !notes.some(
              (note) => note.file === target.candidate.file && note.file.path === target.path
            )
          )
            throw new Error('The note moved or disappeared. Sync again.');
          if (used.has(target.path))
            throw new Error('Another choice already used this note. Review again.');
          await target.commit();
          path = target.path;
          used.add(path);
          identity = sourceKey(target.candidate.book);
        } else {
          path = await create(match);
          identity = sourceKey(book);
        }
        if (task.cancelled()) break;
        if (remember) {
          const rule: SavedMatch = {
            folder,
            source: sourceKey(book),
            title: book.title,
            author: book.author,
            target: identity,
            path,
            separate: !target,
            pinned: notes.some((n) => n.file.path !== path && sourceKey(n.book) === identity),
          };
          settingsStore.actions.setBookMatch(rule);
        }
        results.push({
          match,
          added: target ? target.added : highlights.length,
          destination: { path, via: target ? 'chosen' : 'separate' },
        });
      } catch (e) {
        results.push({ match, added: 0, error: e instanceof Error ? e.message : String(e) });
      }
    }
    return results;
  } finally {
    task.finish();
  }
}
