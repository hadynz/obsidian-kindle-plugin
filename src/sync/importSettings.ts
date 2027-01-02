import { get } from 'svelte/store';

import { AmazonRegions } from '~/amazonRegion';
import type { AmazonAccount } from '~/models';
import { settingsStore } from '~/store';
import type { Settings, TemplateKey } from '~/store/settingsStore';

export type ImportSettings = Pick<
  Settings,
  | TemplateKey
  | 'highlightsFolder'
  | 'amazonBooks'
  | 'metadata'
  | 'amazonRegion'
  | 'appearance'
  | 'individualHighlights'
  | 'highlightFilename'
  | 'includeBlockIds'
  | 'ignoredBooks'
  | 'bookMatches'
> & { region: AmazonAccount };

// The store mutates in place. Keep only inputs needed to match and render
// notes, without retaining the full vault history on a completed result.
export function captureImportSettings(): ImportSettings {
  const s = get(settingsStore);
  return {
    highlightsFolder: s.highlightsFolder,
    amazonBooks: s.amazonBooks,
    region: AmazonRegions[s.amazonRegion] ?? AmazonRegions.global,
    ignoredBooks: [...(s.ignoredBooks ?? [])],
    bookMatches: [...(s.bookMatches ?? [])],
    appearance: { ...s.appearance },
    metadata: s.metadata,
    amazonRegion: s.amazonRegion,
    individualHighlights: s.individualHighlights,
    highlightFilename: s.highlightFilename,
    includeBlockIds: s.includeBlockIds,
    fileTemplate: s.fileTemplate,
    fileNameTemplate: s.fileNameTemplate,
    highlightTemplate: s.highlightTemplate,
    individualTemplate: s.individualTemplate,
  };
}
