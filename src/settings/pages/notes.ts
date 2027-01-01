import { group, Page, page, row } from '../navigation';
import type { PreviewPanel } from '../panel';

import { actions, choice, custom, Refresh, state, toggle } from './controls';
export function notesPage(
  reviewBlockIds: () => void,
  preview: PreviewPanel,
  refresh: Refresh
): Page {
  const simple = () => !state().highlightTemplate;
  const ids = () => state().includeBlockIds;
  return page(
    'Notes and highlights',
    'Style passages, comments and Kindle links.',
    () => (simple() ? state().appearance.style : 'Custom'),
    group(
      undefined,
      preview.row('Formatting'),
      custom('highlightTemplate', refresh),
      choice(
        'style',
        'Highlight style',
        'Show passages as plain text, quotes or highlighted text.',
        ['Plain', 'Quote', 'Marked'],
        simple
      ),
      choice(
        'separator',
        'Between highlights',
        'Choose how to separate passages in the same note.',
        ['Line', 'Space', 'Dots'],
        simple
      ),
      choice(
        'personal',
        'Personal notes',
        'Format comments you wrote alongside a highlight.',
        ['Callout', 'Plain text', 'Italic'],
        simple
      ),
      toggle(
        'link',
        'Link to Kindle locations',
        'Add a link to open the passage in Kindle.',
        () => state().appearance.link,
        (link) => actions.setAppearance({ link }),
        simple
      ),
      toggle(
        'breaks',
        'Restore Chinese line breaks',
        'Start a new line after punctuation such as 。！？ or 」 followed by spaces or tabs.',
        () => state().appearance.breaks,
        (breaks) => actions.setAppearance({ breaks })
      ),
      toggle(
        'legacyNote',
        'Include book details',
        'Add a metadata section to new notes.',
        () => !!state().appearance.legacyNote,
        (legacyNote) => actions.setAppearance({ legacyNote }),
        () => !state().fileTemplate
      ),
      custom('fileTemplate', refresh)
    ),
    group(
      'Sync behavior',
      row('Include block IDs', (s) => {
        s.settingEl.dataset.key = 'includeBlockIds';
        const describe = () =>
          s.setDesc(
            ids()
              ? 'New books use links to individual highlights and keep them in reading order.'
              : 'Enable links and reading order for new books. When off, sync appends highlights. Back up the plugin’s tracking folder with your vault.'
          );
        describe();
        s.addToggle((t) => {
          t.toggleEl.setAttribute('aria-label', 'Include block IDs');
          t.setValue(ids()).onChange((include) => {
            actions.setIncludeBlockIds(include);
            describe();
            refresh('Include block IDs');
          });
        });
      }),
      toggle(
        'hideBlockIds',
        'Hide block IDs in Live Preview',
        'Edit a line to reveal its ID. This also applies to existing block IDs.',
        () => state().hideBlockIds,
        actions.setHideBlockIds,
        ids
      ),
      row('Block IDs in existing notes', (s) => {
        s.setDesc(
          'Review notes before removing IDs, or restore them from a backup.'
        ).addButton((b) => b.setButtonText('Review notes').onClick(reviewBlockIds));
      })
    )
  );
}
