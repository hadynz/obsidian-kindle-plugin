import { AmazonRegions, orderedAmazonRegions } from '~/amazonRegion';
import type FileManager from '~/fileManager';
import type { AmazonAccountRegion } from '~/models';
import { settingsStore } from '~/store';
import { signOut } from '~/sync/syncAmazon/signOut';
import { syncCancellation } from '~/sync/syncCancellation';

import { group, Page, page, row } from '../navigation';
import type { PreviewPanel } from '../panel';

import { actions, Refresh, state, toggle } from './controls';
const region = () => AmazonRegions[state().amazonRegion];

function regionDescription(): string {
  const { name, hostname, storefront, notebookUrl } = region();
  const hint =
    storefront === hostname
      ? 'Select the store for your Kindle notebook.'
      : name + ' uses ' + hostname + ' for Kindle books and sign-in.';
  return hint + ' ' + notebookUrl;
}

export function syncPage(
  fileManager: FileManager,
  preview: PreviewPanel,
  refresh: Refresh
): Page {
  return page(
    'Sync',
    'Choose an Amazon store and import options.',
    () => region().storefront,
    group(
      undefined,
      preview.row('Amazon Kindle'),
      row(
        'Signed in to Amazon',
        (s) => {
          if (!state().isLoggedIn) return;
          const count = fileManager.getKindleFiles().length;
          s.addButton((b) =>
            b
              .setButtonText('Sign out')
              .setDisabled(syncCancellation.isActive)
              .onClick(async () => {
                if (syncCancellation.isActive) return;
                b.setDisabled(true).setButtonText('Signing out…');
                if (await signOut()) refresh('Amazon region');
                else b.setDisabled(false).setButtonText('Sign out');
              })
          );
          return settingsStore.subscribe(({ lastSyncBySource }) => {
            const date = lastSyncBySource.amazon;
            const when = date
              ? 'Last synced ' + window.moment(date).fromNow()
              : 'No Amazon sync recorded';
            s.setDesc(String(count) + ' books · ' + when);
          });
        },
        () => state().isLoggedIn
      ),
      row('Amazon region', (s) => {
        s.settingEl.addClass('ks-region');
        s.setDesc(regionDescription());
        s.addDropdown((d) => {
          d.selectEl.setAttribute('aria-label', 'Amazon region');
          for (const k of orderedAmazonRegions()) {
            d.addOption(k, AmazonRegions[k].name + ' (' + AmazonRegions[k].storefront + ')');
          }
          d.setValue(state().amazonRegion)
            .setDisabled(syncCancellation.isActive)
            .onChange((value) => {
              if (!syncCancellation.isActive)
                actions.setAmazonRegion(value as AmazonAccountRegion);
              d.setValue(state().amazonRegion);
              s.setDesc(regionDescription());
            });
        });
      }),
      row('Books to import', (s) => {
        s.settingEl.addClass('ks-region');
        s.setDesc(
          'Include unread ebooks and books without highlights by choosing the whole library. Switching back keeps existing notes.'
        );
        s.addDropdown((d) => {
          d.selectEl.setAttribute('aria-label', 'Books to import');
          d.addOption('highlights', 'Books with highlights')
            .addOption('all', 'All books in my Kindle library')
            .setValue(state().amazonBooks)
            .setDisabled(syncCancellation.isActive)
            .onChange((value) => {
              if (!syncCancellation.isActive && (value === 'all' || value === 'highlights'))
                actions.setAmazonBooks(value);
              d.setValue(state().amazonBooks);
            });
        });
      }),
      toggle(
        'startup',
        'Sync on startup',
        'Check Amazon when Obsidian opens.',
        () => state().syncOnBoot,
        actions.setSyncOnBoot
      ),
      row('Download book details', (s) => {
        s.settingEl.dataset.key = 'metadata';
        s.addToggle((t) =>
          t
            .setValue(state().metadata.amazon)
            .onChange((amazon) => actions.setMetadata({ amazon }))
        );
        return settingsStore.subscribe(() => {
          s.setDesc(
            'Get the ISBN, publisher and page count from product pages on ' +
              region().hostname +
              ' when a template needs them.'
          );
        });
      })
    ),
    group(
      'My Clippings',
      toggle(
        'remember',
        'Remember the last file',
        'Reuse the file on this device when permitted. Choose it again if access expires.',
        () => state().rememberClippings,
        (value) => {
          actions.setRememberClippings(value);
          refresh('Remember the last file');
        }
      ),
      row(
        'Saved file',
        (s) => {
          s.setDesc(state().clippingsFile?.name ?? '');
          s.addButton((b) =>
            b.setButtonText('Forget file').onClick(() => {
              void actions.setClippingsFile();
              refresh('Remember the last file');
            })
          );
        },
        () => !!(state().rememberClippings && state().clippingsFile)
      )
    )
  );
}
