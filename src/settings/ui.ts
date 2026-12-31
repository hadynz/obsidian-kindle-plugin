import { App, ButtonComponent, Modal, setIcon, Setting, TextAreaComponent } from 'obsidian';

import { settingsStore } from '~/store';

import { Group, group, row } from './navigation';

export function button(
  parent: HTMLElement,
  label: string,
  clicked: () => void,
  icon?: string
): HTMLButtonElement {
  const control = new ButtonComponent(parent).setButtonText(label).onClick(clicked);
  if (icon) {
    const span = control.buttonEl.createSpan({ cls: 'ks-icon' });
    setIcon(span, icon);
    control.buttonEl.prepend(span);
  }
  return control.buttonEl;
}

export function companion(): Group {
  return group(undefined, {
    name: 're:read for iPhone',
    searchable: false,
    render: ({ settingEl }) => {
      settingEl.empty();
      settingEl.addClass('ks-banner');
      const link = settingEl.createEl('a', {
        cls: 'ks-companion',
        href: 'https://hady.geek.nz/reread/?utm_source=obsidian',
        attr: { target: '_blank', rel: 'noopener noreferrer' },
      });
      const logo = link.createSpan({
        cls: 'ks-logo',
        text: 're',
        attr: { 'aria-hidden': 'true' },
      });
      logo.createSpan({ text: ':' });
      const copy = link.createDiv();
      copy.createDiv({ cls: 'setting-item-name', text: 're:read for iPhone' });
      copy.createDiv({
        cls: 'setting-item-description',
        text: 'Revisit your Kindle highlights on the go. Export to Obsidian or Notion.',
      });
      setIcon(link.createSpan({ cls: 'ks-external' }), 'external-link');
    },
  });
}

function external(setting: Setting, title: string, url: string): void {
  setting.addButton((b) =>
    b.setButtonText(title).onClick(() => {
      setting.settingEl.win.open(url, '_blank', 'noopener,noreferrer');
    })
  );
}

export function about(version: string): Group {
  const repo = 'https://github.com/hadynz/obsidian-kindle-plugin';
  return group(
    'About',
    row('Kindle Highlights', (s) => {
      s.settingEl.addClass('ks-about');
      s.setDesc('Version ' + version);
      external(s, 'What’s new', repo + '/releases/tag/' + version);
      external(s, 'Documentation', repo + '#readme');
    }),
    row('Support development', (s) => {
      s.settingEl.addClass('ks-about');
      external(s, 'Sponsor', 'https://github.com/sponsors/hadynz');
      external(s, 'Buy me a coffee', 'https://www.buymeacoffee.com/hadynz');
    })
  );
}

export class IgnoredModal extends Modal {
  constructor(
    app: App,
    private current: string[],
    private titles: string[],
    private saved: () => void
  ) {
    super(app);
  }
  onOpen(): void {
    this.titleEl.setText('Ignored books');
    this.contentEl.createEl('p', {
      text: 'Enter one title or phrase per line. Sync skips any title containing a match, regardless of capitalisation.',
    });
    const area = new TextAreaComponent(this.contentEl)
      .setPlaceholder('The Way of Kings\nGetting Things Done\nMidnight in Cairo')
      .setValue(this.current.join('\n'));
    area.inputEl.rows = 6;
    area.inputEl.addClass('ks-ignored');
    area.inputEl.setAttribute('aria-label', 'Ignored titles');
    const status = this.contentEl.createEl('small', { attr: { role: 'status' } });
    const phrases = () =>
      Array.from(
        new Set(
          area
            .getValue()
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean)
        )
      );
    const match = () => {
      const list = phrases().map((t) => t.toLowerCase());
      const hits = this.titles.filter((t) => list.some((q) => t.toLowerCase().includes(q)));
      status.setText(
        !list.length
          ? ''
          : hits.length
          ? 'Matches in the sample library · ' + hits.join(', ')
          : 'No matches in the sample books.'
      );
    };
    area.onChange(match);
    match();
    const actions = this.contentEl.createDiv({ cls: 'modal-button-container' });
    button(actions, 'Cancel', () => this.close());
    button(actions, 'Save', () => {
      settingsStore.actions.setIgnoredBooks(phrases());
      this.close();
      this.saved();
    }).addClass('mod-cta');
    area.inputEl.focus();
  }
}
