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
      downloadBookMetadata: true,
      inactiveTemplates: { fileTemplate: 'not active' },
    };
    const { fileRenderer, fileNameRenderer } = getRenderers(settings);
    for (const { entry } of samples) {
      const result = renderSample(entry, settings, 'fileTemplate');
      expect(result.error).toBe('');
      expect(result.md).toBe(fileRenderer.render(entry));
      expect(result.md).not.toContain('not active');
      expect(result.filename).toBe(fileNameRenderer.render(entry.book, entry.metadata));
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
