import type { App } from 'obsidian';

import { basesEnabled, supportsBases } from '~/library';

import { group, Page, page, row } from '../navigation';
import type { PreviewPanel } from '../panel';

import { actions, choice, custom, Refresh, state, toggle } from './controls';
export function notesPage(
  app: App,
  reviewBlockIds: () => void,
  preview: PreviewPanel,
  refresh: Refresh
): Page {
  const simple = () => !state().highlightTemplate;
  const individual = () => state().individualHighlights;
  const ids = () => state().includeBlockIds;
  return page(
    'Notes and highlights',
    'Style passages, comments and Kindle links.',
    () => (individual() ? 'Individual notes' : simple() ? state().appearance.style : 'Custom'),
    group(
      undefined,
      preview.row('New books'),
      row(
        'One note per highlight',
        (s) => {
          s.settingEl.dataset.key = 'individualHighlights';
          const enabled = basesEnabled(app);
          s.setDesc(
            enabled
              ? 'Create a linked note per passage and a table in the book note. Edit the layout under Templates → Highlight note. Existing books keep their layout.'
              : 'Enable the Bases core plugin in Obsidian 1.9.10 or later to use individual notes.'
          );
          s.addToggle((t) => {
            t.toggleEl.setAttribute('aria-label', 'One note per highlight');
            t.setDisabled(!enabled && !individual());
            t.setValue(individual()).onChange((value) => {
              actions.setIndividualHighlights(value);
              t.setDisabled(!enabled && !value);
              refresh('One note per highlight');
            });
          });
        },
        () => supportsBases() || individual()
      ),
      row(
        'Highlight filenames',
        (s) => {
          s.setDesc(
            'Each book gets a folder under Highlights. A book with 100 highlights creates 101 notes.'
          );
          s.addDropdown((d) => {
            d.selectEl.setAttribute('aria-label', 'Highlight filenames');
            d.addOption('book', 'Book + location').addOption('location', 'Location only');
            d.setValue(state().highlightFilename).onChange((value) =>
              actions.setHighlightFilename(value === 'location' ? 'location' : 'book')
            );
          });
        },
        individual
      )
    ),
    group(
      'Formatting',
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
        () => simple() && !individual()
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
        'Include a metadata section',
        'Show the Amazon link, author and available publication information in the body of new notes.',
        () => !!state().appearance.legacyNote,
        (legacyNote) => actions.setAppearance({ legacyNote }),
        () => !state().fileTemplate
      ),
      custom('fileTemplate', refresh)
    ),
    group(
      'Sync behavior',
      row(
        'Import history',
        (s) => {
          s.setDesc(
            'Individual notes use local tracking. Back up the plugin’s tracking folder with your vault.'
          );
        },
        individual
      ),
      row(
        'Include block IDs',
        (s) => {
          s.settingEl.dataset.key = 'includeBlockIds';
          const describe = () =>
            s.setDesc(
              ids()
                ? 'New books use links to individual highlights and keep them in reading order.'
                : 'Enable links to individual highlights in new books. When off, back up the plugin’s tracking folder with your vault.'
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
        },
        () => !individual()
      ),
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
