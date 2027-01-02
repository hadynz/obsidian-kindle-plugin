import { Modal, Setting, stringifyYaml } from 'obsidian';

import { AmazonRegions } from '~/amazonRegion';
import { metadata } from '~/metadata';
import {
  allFields,
  available,
  fieldLabels,
  MetadataField,
  MetadataOptions,
  providerLabel,
} from '~/metadata/options';
import { missingProperties } from '~/metadata/properties';
import { settingsStore } from '~/store';

import { group, Page, page, Row, row } from '../navigation';
import type { PreviewPanel } from '../panel';
import { samples } from '../samples';

import { actions, Refresh, state, toggle } from './controls';

const options = () => state().metadata;
const descriptions: Record<MetadataField, string> = {
  genres: 'Filter books by genre or connect them to other notes.',
  rating: 'Average reader rating on Apple Books, out of five.',
  publicationYear: 'The year this edition was published.',
  publisher: 'The publisher listed on Amazon.',
  pages: 'The print length listed on Amazon.',
};

function property(field: MetadataField): Row {
  return row(
    fieldLabels[field],
    (s) => {
      let disableFormat: ((disabled: boolean) => void) | undefined;
      s.setDesc(descriptions[field]);
      if (field === 'genres')
        s.addDropdown((d) => {
          disableFormat = (disabled) => d.setDisabled(disabled);
          d.selectEl.setAttribute('aria-label', 'Save genres as');
          d.addOption('property', 'Properties')
            .addOption('tags', 'Tags')
            .addOption('links', 'Links');
          d.setValue(options().genreFormat)
            .setDisabled(!options().fields.genres)
            .onChange((value) => {
              const genreFormat = value === 'links' || value === 'tags' ? value : 'property';
              actions.setMetadata({ genreFormat });
            });
        });
      s.addToggle((t) => {
        t.toggleEl.setAttribute('aria-label', fieldLabels[field]);
        t.setValue(options().fields[field]).onChange((value) => {
          actions.setMetadata({ fields: { ...options().fields, [field]: value } });
          disableFormat?.(!value);
        });
      });
    },
    () => available(field, options())
  );
}

function activity(): Row {
  return row('Metadata sync', (s) =>
    metadata.subscribe((progress) => {
      const { total, completed, paused, failed, unmatched, checked } = progress;
      const waiting = completed < total;
      const time = checked ? ' · Last checked ' + window.moment(checked).fromNow() : '';
      s.clear();
      if (!allFields.some((field) => options().fields[field] && available(field, options()))) {
        s.setDesc(
          'Enable a provider and choose properties to sync. Highlights sync independently.'
        );
        return;
      }
      s.setDesc(
        waiting
          ? (paused ? 'Paused · ' : 'Checking books · ') +
              String(completed) +
              ' of ' +
              String(total)
          : total
          ? String(completed - failed.length - unmatched.length) +
            ' matched · ' +
            String(unmatched.length) +
            ' with no match · ' +
            String(failed.length) +
            ' failed' +
            time
          : 'Check existing book notes in your destination. Only missing properties are added.'
      );
      if (waiting)
        s.addButton((b) =>
          b
            .setButtonText(paused ? 'Resume' : 'Pause')
            .onClick(paused ? metadata.resume : metadata.pause)
        );
      else
        s.addButton((b) =>
          b.setButtonText(total ? 'Refresh all' : 'Fetch metadata').onClick(metadata.refresh)
        );
      if (failed.length)
        s.addButton((b) => b.setButtonText('Retry failed').onClick(metadata.retry));
    })
  );
}

export function metadataPage(refresh: Refresh, preview?: PreviewPanel): Page {
  const change = (name: string, patch: Partial<MetadataOptions>) => {
    actions.setMetadata(patch);
    refresh(name);
  };
  return page(
    'Book metadata',
    'Choose providers, genres, ratings and other book properties.',
    () => providerLabel(options()),
    group(undefined, ...(preview ? [preview.row('Book properties')] : []), activity()),
    group(
      'Providers',
      toggle(
        'appleBooks',
        'Apple Books',
        'Send book titles and authors to Apple to find genres, ratings and publication years.',
        () => options().apple,
        (apple) => change('Apple Books', { apple })
      ),
      row('Amazon', (s) => {
        s.settingEl.dataset.key = 'metadata';
        s.setDesc(
          'Use the ASIN to get publishers, page counts and publication dates from ' +
            AmazonRegions[state().amazonRegion].hostname +
            '. Apple Books takes priority when both are enabled.'
        );
        s.addToggle((t) => {
          t.toggleEl.setAttribute('aria-label', 'Amazon');
          t.setValue(options().amazon).onChange((amazon) => change('Amazon', { amazon }));
        });
      })
    ),
    group('Book properties', ...allFields.map(property)),
    group(
      undefined,
      row('Existing notes', (s) => {
        s.setDesc(
          'Only missing properties are added. Changing the format won’t replace previous values or remove tags.'
        );
      })
    )
  );
}

// Obsidian has no public API for navigating to a plugin subpage from
// a sync result. Render the same native rows in a modal there.
export class MetadataModal extends Modal {
  private cleanups: Array<() => void> = [];
  onOpen(): void {
    this.setTitle('Book metadata');
    this.render();
  }
  private render(): void {
    this.clearRows();
    const page = metadataPage(() => this.render());
    for (const section of page.items) {
      const rows = section.items.filter((item) => !item.visible || item.visible());
      if (section.heading && rows.length)
        new Setting(this.contentEl).setName(section.heading).setHeading();
      for (const item of rows) {
        const dispose = item.render(new Setting(this.contentEl));
        if (dispose) this.cleanups.push(dispose);
      }
    }
    const example = this.contentEl.createEl('details');
    example.createEl('summary', { text: 'Preview properties' });
    const sample = example.createEl('pre');
    this.cleanups.push(
      settingsStore.subscribe((s) => {
        sample.setText(
          stringifyYaml(missingProperties({}, samples[0].entry.metadata ?? {}, s.metadata))
        );
      })
    );
    new Setting(this.contentEl).addButton((b) =>
      b
        .setButtonText('Done')
        .setCta()
        .onClick(() => this.close())
    );
  }
  onClose(): void {
    this.clearRows();
  }
  private clearRows(): void {
    for (const cleanup of this.cleanups) cleanup();
    this.cleanups = [];
    this.contentEl.empty();
  }
}
