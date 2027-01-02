import { App, normalizePath, Notice } from 'obsidian';

import { openFolderPicker } from '~/components/folderPicker';
import { isVaultFolder } from '~/components/folderPicker/folders';
import { basesEnabled, getOrCreateLibrary, libraryPath, supportsBases } from '~/library';
import { settingsStore } from '~/store';

import { BookMatchesModal } from '../bookMatches';
import { group, Page, page, row } from '../navigation';
import type { PreviewPanel } from '../panel';
import { samples } from '../samples';
import { IgnoredModal } from '../ui';

import { actions, choice, custom, Refresh, state, toggle } from './controls';

const folder = () => normalizePath(state().highlightsFolder) || '/';
const folderName = () => (folder() === '/' ? 'Vault root' : folder());

function libraryRow(app: App) {
  return row(
    'Kindle library',
    (s) => {
      if (!basesEnabled(app)) {
        s.setDesc('Enable Bases in Settings → Core plugins to browse your imported books.');
        return;
      }
      let unsubscribe: () => void;
      s.addButton((button) => {
        const update = () => {
          const exists = app.vault.getFileByPath(libraryPath(folder()));
          s.setDesc(
            !exists && state().createLibraryOnFirstBook
              ? 'Your first book will create a library here with Obsidian Bases.'
              : 'Browse and organise books from across your vault with Obsidian Bases.'
          );
          button.setButtonText(exists ? 'Open library' : 'Create library');
          button.setDisabled(!isVaultFolder(app.vault, folder()));
        };
        unsubscribe = settingsStore.subscribe(update);
        button.onClick(async () => {
          button.setDisabled(true);
          try {
            const library = await getOrCreateLibrary(app, folder());
            if (state().createLibraryOnFirstBook) actions.finishLibrarySetup();
            await app.workspace.getLeaf('tab').openFile(library);
          } catch {
            new Notice(
              'Could not open the Kindle library. Check the highlights folder and try again.'
            );
          } finally {
            update();
          }
        });
      });
      return () => unsubscribe();
    },
    supportsBases
  );
}

export function libraryPage(app: App, preview: PreviewPanel, refresh: Refresh): Page {
  const simple = () => !state().fileNameTemplate;
  return page(
    'Library',
    'Choose a folder, name files and skip books.',
    folderName,
    group(
      undefined,
      preview.row('Destination'),
      row('Highlights folder', (s) => {
        const update = () => {
          s.setDesc(
            isVaultFolder(app.vault, folder())
              ? 'New books go to ' +
                  normalizePath(folder() + '/Books') +
                  '. Existing files stay in place.'
              : folderName() + ' (missing)'
          );
        };
        update();
        s.addButton((b) =>
          b.setButtonText('Browse').onClick(() => openFolderPicker(app, update))
        );
      }),
      libraryRow(app),
      choice(
        'format',
        'Filename',
        'Choose how to name new book notes.',
        ['Author – Title', 'Title – Author', 'Title', 'Legacy'],
        simple
      ),
      custom('fileNameTemplate', refresh),
      toggle(
        'cleanup',
        'Remove text in parentheses',
        'Omit parenthetical text from new filenames, including text in full-width parentheses. Book titles stay intact.',
        () => state().appearance.cleanup,
        (cleanup) => actions.setAppearance({ cleanup }),
        () => simple() || /\btitle\b/.test(state().fileNameTemplate ?? '')
      )
    ),
    group(
      'Import rules',
      row('Book matches', (s) => {
        s.setDesc('Manage saved choices for matching books across imports.').addButton((b) =>
          b.setButtonText('Manage').onClick(() => new BookMatchesModal(app).open())
        );
      }),
      row('Ignored books', (s) => {
        const render = () => {
          const ignored = state().ignoredBooks ?? [];
          s.setDesc(
            ignored.length
              ? String(ignored.length) +
                  (ignored.length === 1 ? ' title phrase' : ' title phrases')
              : 'Skip books by title or phrase.'
          );
          s.clear();
          s.addButton((b) =>
            b.setButtonText(ignored.length ? 'Edit' : 'Add titles').onClick(() =>
              new IgnoredModal(
                app,
                ignored,
                samples.map((sample) => sample.entry.book.title),
                render
              ).open()
            )
          );
        };
        render();
      })
    )
  );
}
