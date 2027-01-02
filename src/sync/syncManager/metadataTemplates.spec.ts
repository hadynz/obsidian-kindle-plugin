import { get } from 'svelte/store';

import type FileManager from '~/fileManager';
import type { Book, KindleFile } from '~/models';
import { getRenderers } from '~/rendering';
import { scrapeBookMetadata } from '~/scraper';
import { settingsStore } from '~/store';

import { BookIndex } from './bookIndex';
import { templateProviders } from './metadataTemplates';
import SyncManager from './';

jest.mock('~/scraper', () => ({ scrapeBookMetadata: jest.fn() }));

const templatesRequireBookMetadata = (note?: string, file?: string) =>
  templateProviders(note, file).amazon;
it('selects providers by template fields', () => {
  expect(templateProviders('{{ genres }} {{ description }}')).toEqual({
    apple: true,
    amazon: false,
  });
  expect(templateProviders('{{ publicationYear }}')).toEqual({ apple: true, amazon: true });
  expect(templateProviders('{{ publisher }}')).toEqual({ apple: false, amazon: true });
});

const minimalNote = '# {{title}}\n{{highlights}}';

describe('templatesRequireBookMetadata', () => {
  it('uses the default template when none is configured', () => {
    expect(templatesRequireBookMetadata()).toBe(true);
    expect(templatesRequireBookMetadata('', '')).toBe(true);
  });

  it.each(['isbn', 'pages', 'publicationDate', 'publisher', 'authorUrl'])(
    'recognizes note template field %s',
    (field) => {
      expect(templatesRequireBookMetadata(`{{ ${field} }}`)).toBe(true);
    }
  );

  it('skips a metadata-free note and default filename', () => {
    expect(templatesRequireBookMetadata(minimalNote)).toBe(false);
  });

  it('requests filename metadata only for publication dates and ISBNs', () => {
    expect(
      templatesRequireBookMetadata(minimalNote, '{{ publicationDate | default("") }}')
    ).toBe(true);
    expect(templatesRequireBookMetadata(minimalNote, '{{ isbn }}-{{ title }}')).toBe(true);
    expect(
      templatesRequireBookMetadata(minimalNote, '{{ asin }}-{{ pages }}-{{ title }}')
    ).toBe(false);
  });

  it('does not mistake prose, comments or literals for variables', () => {
    expect(
      templatesRequireBookMetadata(
        'ISBN and publisher: {{ "pages" }} {# {{authorUrl}} #} {% raw %}{{isbn}}{% endraw %}'
      )
    ).toBe(false);
  });

  it.each([
    '{% if title %}{{title}}{% else %}{{publisher}}{% endif %}',
    '{% set value %}{{publisher}}{% endset %}{{value}}',
    '{% trim %}{{authorUrl}}{% endtrim %}',
    '{% macro metadata() %}{{isbn}}{% endmacro %}{{metadata()}}',
    '{{ {"name": publicationDate}["name"] }}',
    '{% include title %}',
    '{% invalidtag %}',
  ])('preserves downloads for complex or unknown template %s', (template) => {
    expect(templatesRequireBookMetadata(template)).toBe(true);
  });
});

describe('SyncManager metadata downloads', () => {
  const book: Book = { title: 'Example', author: 'Ada Example', id: '1', asin: 'TEST' };
  const metadata = { publisher: 'Example Publisher', publicationDate: '2024-01-01' };
  const highlights = [{ id: 'H1', text: 'A highlight' }];
  const createFile = jest.fn();
  const manager = new SyncManager({ createFile } as unknown as FileManager);
  const files = new BookIndex<KindleFile>([], (file) => file.book);
  const download = scrapeBookMetadata as jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    download.mockResolvedValue(metadata);
    settingsStore.actions.setMetadata({ amazon: true });
    settingsStore.actions.setFileTemplate(minimalNote);
    settingsStore.actions.setFileNameTemplate(undefined);
  });

  it('creates a new note without downloading unused metadata', async () => {
    await manager.syncBook(book, highlights, files);
    expect(download).not.toHaveBeenCalled();
    expect(createFile).toHaveBeenCalledWith(
      book,
      undefined,
      expect.stringContaining('A highlight'),
      1,
      [expect.stringMatching(/^H1-/)],
      false,
      expect.objectContaining({ highlightsFolder: '/' })
    );
  });

  it('passes downloaded metadata unchanged to the note and filename renderers', async () => {
    settingsStore.actions.setFileTemplate('{{ publisher }}\n{{highlights}}');
    settingsStore.actions.setFileNameTemplate('{{ publicationDate }}-{{title}}');
    await manager.syncBook(book, highlights, files);
    expect(download).toHaveBeenCalledWith(
      book,
      expect.objectContaining({ hostname: 'amazon.com' })
    );
    expect(createFile).toHaveBeenCalledWith(
      book,
      { ...metadata, publicationYear: 2024 },
      expect.stringContaining(metadata.publisher),
      1,
      [expect.stringMatching(/^H1-/)],
      false,
      expect.objectContaining({ highlightsFolder: '/' })
    );
    expect(getRenderers(get(settingsStore)).fileNameRenderer.render(book, metadata)).toBe(
      '2024-01-01-Example.md'
    );
  });

  it('keeps the original destination and templates across a delayed metadata read', async () => {
    settingsStore.actions.setFileTemplate('{{ publisher }} - {{ highlights }}');
    download.mockImplementationOnce(() => {
      settingsStore.actions.setFileTemplate('Changed');
      settingsStore.actions.setHighlightsFolder('Elsewhere');
      return Promise.resolve(metadata);
    });
    try {
      await manager.syncBook(book, highlights, files);
      expect(createFile).toHaveBeenCalledWith(
        book,
        { ...metadata, publicationYear: 2024 },
        expect.stringContaining('Example Publisher'),
        1,
        expect.any(Array),
        false,
        expect.objectContaining({ highlightsFolder: '/' })
      );
    } finally {
      settingsStore.actions.setHighlightsFolder('/');
    }
  });

  it('downloads when only the filename requires metadata', async () => {
    settingsStore.actions.setFileNameTemplate('{{ publicationDate }}-{{title}}');
    await manager.syncBook(book, highlights, files);
    expect(download).toHaveBeenCalledWith(
      book,
      expect.objectContaining({ hostname: 'amazon.com' })
    );
  });

  it('uses the active layout and ignores disabled custom templates', async () => {
    settingsStore.actions.setFileTemplate(undefined);
    settingsStore.actions.setFileNameTemplate('{{ isbn }}');
    await manager.syncBook(book, highlights, files);
    expect(download).toHaveBeenCalledTimes(1);
    settingsStore.actions.setFileNameTemplate(undefined);
    await manager.syncBook(book, highlights, files);
    expect(download).toHaveBeenCalledTimes(1);
    settingsStore.actions.setAppearance({ legacyNote: true });
    await manager.syncBook(book, highlights, files);
    expect(download).toHaveBeenCalledTimes(2);
    settingsStore.actions.setAppearance({ legacyNote: false });
  });

  it('respects the existing download setting and ASIN requirement', async () => {
    settingsStore.actions.setFileTemplate('{{ publisher }}\n{{highlights}}');
    settingsStore.actions.setMetadata({ amazon: false });
    await manager.syncBook(book, highlights, files);
    settingsStore.actions.setMetadata({ amazon: true });
    await manager.syncBook({ ...book, asin: undefined }, highlights, files);
    expect(download).not.toHaveBeenCalled();
    expect(createFile).toHaveBeenCalledTimes(2);
  });
});
