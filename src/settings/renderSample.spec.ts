import { get } from 'svelte/store';

import { getRenderers } from '~/rendering';
import { settingsStore } from '~/store';
import { withBlockIds } from '~/utils/highlightIdentity';

import { renderSample } from './renderSample';
import { samples } from './samples';

it.each([true, false])(
  'previews the same content and file name as sync with block IDs %s',
  (includeBlockIds) => {
    const settings = {
      ...get(settingsStore),
      includeBlockIds,
      metadata: { ...get(settingsStore).metadata, amazon: true },
      inactiveTemplates: { fileTemplate: 'not active' },
    };
    const { fileRenderer, fileNameRenderer } = getRenderers(settings);
    for (const { entry } of samples) {
      const result = renderSample(entry, settings, 'fileTemplate');
      expect(result.error).toBe('');
      expect(result.md).toBe(fileRenderer.render(entry));
      expect(result.md).not.toContain('not active');
      expect(result.filename).toBe(
        'Books/' + fileNameRenderer.render(entry.book, entry.metadata)
      );
      expect(result.md.includes('^ref-')).toBe(includeBlockIds);
    }
    const entry = {
      ...samples[0].entry,
      highlights: withBlockIds([{ text: '', id: '7', note: 'Standalone comment' }]),
    };
    const preview = renderSample(entry, settings);
    expect(preview.md).toBe(fileRenderer.render(entry));
    expect(preview.md).toContain('Standalone comment');
  }
);

it('validates drafts without changing the settings used for sync', () => {
  const { entry } = samples[0];
  const settings = get(settingsStore);
  const saved = settings.fileTemplate;
  expect(
    renderSample(entry, { ...settings, fileTemplate: '   ' }, 'fileTemplate').error
  ).toContain('Enter a template');
  expect(
    renderSample(entry, { ...settings, fileTemplate: '{{ title }}' }, 'fileTemplate').error
  ).toContain('highlights');
  expect(
    renderSample(entry, { ...settings, fileNameTemplate: '{{ missing }}' }, 'fileNameTemplate')
      .error
  ).toContain('filename');
  expect(
    renderSample(entry, { ...settings, highlightTemplate: '{{ note }}' }, 'highlightTemplate')
      .error
  ).toContain('text');
  expect(settings.fileTemplate).toBe(saved);
});

it('previews the book table and a linked sample highlight without importing files', () => {
  const settings = {
    ...get(settingsStore),
    individualHighlights: true,
    includeBlockIds: true,
    highlightsFolder: 'Reading',
  };
  const { entry } = samples[0];
  const result = renderSample(entry, settings);
  expect(result.error).toBe('');
  expect(result.md).toContain('![[Reading/Book highlights.base]]');
  expect(result.md).not.toContain(entry.highlights[0].text);
  expect(result.highlight.filename).toContain('/The Way of Kings 842.md');
  expect(result.highlight.md).toContain(
    '[[Reading/Books/Brandon Sanderson – The Way of Kings]]'
  );
  expect(result.highlight.md).toContain(entry.highlights[0].text);
  expect(result.highlight.md).not.toContain('^ref-');
  const alternate = renderSample(entry, { ...settings, highlightFilename: 'location' });
  expect(alternate.highlight.filename).toContain('/Loc. 842.md');
});

it('previews an individual note draft even when new books use one file', () => {
  const settings = {
    ...get(settingsStore),
    individualHighlights: false,
    individualTemplate: '{{ bookLink }}\n## My notes\n{{ highlight }}',
  };
  const { entry } = samples[0];
  const result = renderSample(entry, settings, 'individualTemplate');
  expect(result.error).toBe('');
  expect(result.highlight.md).toContain('## My notes');
  expect(result.highlight.md).toContain(entry.highlights[0].text);
  expect(result.highlight.md.match(/^## .+$/gm)).toEqual(['## My notes']);
  expect(renderSample(entry, settings).highlight).toBeUndefined();
  expect(
    renderSample(entry, { ...settings, individualTemplate: '{{ broken' }, 'individualTemplate')
      .error
  ).toBeTruthy();
});

it.each([
  [true, false, 'Fantasy, Epic Fantasy / 4.8 / 2010 / '],
  [false, true, ' /  / 2010 / Example Press'],
  [false, false, ' /  /  / '],
] as const)(
  'previews templates with Apple Books %s and Amazon %s',
  (apple, amazon, expected) => {
    const settings = get(settingsStore);
    const result = renderSample(samples[0].entry, {
      ...settings,
      metadata: { ...settings.metadata, apple, amazon },
      fileTemplate:
        'Start {{ genres | default([]) | join(", ") }} / {{ rating }} / {{ publicationYear }} / {{ publisher }} End\n{{ highlights }}',
    });
    expect(result.error).toBe('');
    expect(result.md).toContain('Start ' + expected + ' End');
  }
);
