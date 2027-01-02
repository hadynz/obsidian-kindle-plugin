import { App, normalizePath, Notice, requireApiVersion, stringifyYaml, TFile } from 'obsidian';
import { get } from 'svelte/store';

import { settingsStore } from '~/store';

export const supportsBases = (): boolean => requireApiVersion('1.9.10');

export function basesEnabled(app: App): boolean {
  // Obsidian has no public core-plugin toggle API. Check the registered
  // file handler and skip setup if the registry is unavailable.
  const { viewRegistry } = app as App & {
    viewRegistry?: { getTypeByExtension?(extension: string): string | null };
  };
  return supportsBases() && viewRegistry?.getTypeByExtension?.('base') === 'bases';
}

export const libraryPath = (folder: string): string =>
  normalizePath(folder + '/Kindle Library.base');

// Read the original nested properties as well as current book notes. The
// generated Base stays independent of filenames, folders and the plugin.
function property(key: string): string {
  const flat = 'note["kindle-' + key + '"]';
  return `if(${flat} != null, ${flat}, note["kindle-sync"].${key})`;
}

function libraryContent(): string {
  const columns = () => [
    'formula.Book',
    'formula.Author',
    'formula.Highlights',
    'formula.Last',
  ];
  const metadataTable = () => ({
    columnSize: {
      'formula.Book': 180,
      'formula.Author': 145,
      'formula.Genres': 160,
      'formula.Rating': 76,
      'formula.Year': 85,
    },
    order: [
      'formula.Book',
      'formula.Author',
      'formula.Genres',
      'formula.Rating',
      'formula.Year',
    ],
  });
  return stringifyYaml({
    filters: {
      and: [
        'file.ext == "md"',
        'file.hasProperty("kindle-bookId") || file.hasProperty("kindle-asin") || file.hasProperty("kindle-sync")',
      ],
    },
    formulas: {
      Title: property('title'),
      Book: 'file.asLink(if(formula.Title, formula.Title, file.name))',
      Author: property('author'),
      Highlights: property('highlightsCount'),
      Last: property('lastAnnotatedDate'),
      Artwork: property('bookImageUrl'),
      Genres:
        'if(note["kindle-genres"] != null, list(note["kindle-genres"]), file.tags.filter(value.startsWith("#books/") || value.startsWith("books/")))',
      Genre: 'if(formula.Genres.length > 0, formula.Genres[0], null)',
      Rating: 'note["kindle-rating"]',
      Year: 'note["kindle-publicationYear"]',
      Cover:
        'if(/^https:\\/\\/[a-zA-Z0-9.-]+\\.(media-amazon|images-amazon|ssl-images-amazon|amazon)\\.com\\//.matches(formula.Artwork), formula.Artwork, null)',
    },
    properties: {
      'formula.Year': { displayName: 'Year' },
      'formula.Last': { displayName: 'Last highlighted' },
    },
    views: [
      { type: 'table', name: 'All books', order: columns() },
      {
        type: 'cards',
        name: 'Bookshelf',
        image: 'formula.Cover',
        imageFit: 'contain',
        imageAspectRatio: 1.5,
        order: ['formula.Book', 'formula.Author'],
      },
      {
        type: 'table',
        name: 'Recently highlighted',
        filters: { and: ['formula.Last != null'] },
        order: columns(),
        sort: [{ property: 'formula.Last', direction: 'DESC' }],
      },
      {
        type: 'table',
        name: 'Most highlighted',
        order: columns(),
        sort: [{ property: 'formula.Highlights', direction: 'DESC' }],
      },
      {
        type: 'table',
        name: 'By author',
        groupBy: { property: 'formula.Author', direction: 'ASC' },
        ...metadataTable(),
      },
      {
        type: 'table',
        name: 'By genre',
        filters: { and: ['formula.Genre != null'] },
        groupBy: { property: 'formula.Genre', direction: 'ASC' },
        ...metadataTable(),
      },
      {
        type: 'table',
        name: 'Highest rated',
        filters: { and: ['formula.Rating != null'] },
        sort: [{ property: 'formula.Rating', direction: 'DESC' }],
        ...metadataTable(),
      },
      {
        type: 'table',
        name: 'Recently published',
        filters: { and: ['formula.Year != null'] },
        sort: [{ property: 'formula.Year', direction: 'DESC' }],
        ...metadataTable(),
      },
    ],
  });
}

export async function getOrCreateLibrary(app: App, folder: string): Promise<TFile> {
  const path = libraryPath(folder);
  const existing = app.vault.getFileByPath(path);
  if (existing) return existing;
  return app.vault.create(path, libraryContent());
}

// Consume setup before any asynchronous work so concurrent imports can't
// race, and deleting or moving the Base never causes a later sync to recreate it.
export async function setupLibrary(app: App, folder: string): Promise<void> {
  if (!get(settingsStore).createLibraryOnFirstBook) return;
  settingsStore.actions.finishLibrarySetup();
  try {
    if (basesEnabled(app)) await getOrCreateLibrary(app, folder);
  } catch {
    new Notice(
      'Your book was saved. To retry creating the Kindle library, go to Kindle Highlights → Library.'
    );
  }
}
