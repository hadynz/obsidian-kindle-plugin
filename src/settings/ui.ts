import { App, ButtonComponent, Modal, setIcon, Setting, TextAreaComponent } from 'obsidian';

import { settingsStore } from '~/store';

export function heading(parent: HTMLElement, title: string, panel = false): void {
  const heading = new Setting(parent).setName(title).setHeading();
  heading.settingEl.addClass(panel ? 'ks-panel-heading' : 'ks-section-heading');
}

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

export class AboutModal extends Modal {
  constructor(app: App, private version: string) {
    super(app);
  }
  onOpen(): void {
    this.titleEl.setText('Kindle Highlights');
    this.contentEl.createEl('small', { text: 'Obsidian community plugin · v' + this.version });
    this.contentEl.createEl('p', {
      text: 'Import Kindle highlights and personal notes from Amazon or My Clippings into your vault.',
    });
    const companion = this.contentEl.createEl('a', {
      cls: 'ks-companion',
      href: 'https://hady.geek.nz/reread/?utm_source=obsidian',
      attr: { target: '_blank', rel: 'noopener noreferrer' },
    });
    const logo = companion.createSpan({
      cls: 'ks-logo',
      text: 're',
      attr: { 'aria-hidden': 'true' },
    });
    logo.createSpan({ text: ':' });
    const copy = companion.createDiv();
    copy.createEl('strong', { text: 're:read for iPhone' });
    copy.createEl('small', {
      text: 'Revisit your Kindle highlights on iPhone and export them to Obsidian or Notion.',
    });
    setIcon(companion.createSpan(), 'external-link');
    const links = this.contentEl.createDiv({ cls: 'ks-about-links' });
    links.createEl('a', {
      text: 'Plugin documentation',
      href: 'https://github.com/hadynz/obsidian-kindle-plugin#readme',
    });
    links.createEl('a', {
      text: 'Buy me a coffee',
      href: 'https://www.buymeacoffee.com/hadynz',
    });
  }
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
