import { ButtonComponent, Notice, TextAreaComponent, TextComponent } from 'obsidian';
import { get } from 'svelte/store';

import { resolveTemplates } from '~/rendering';
import { Settings, settingsStore, TemplateKey, withTemplate } from '~/store/settingsStore';

import { button } from './ui';

export const labels: Record<TemplateKey, string> = {
  fileNameTemplate: 'Filename',
  fileTemplate: 'Book',
  highlightTemplate: 'Highlight',
};

const common = [
  'title',
  'longTitle',
  'author',
  'authorsLastNames',
  'firstAuthorFirstName',
  'firstAuthorLastName',
  'secondAuthorFirstName',
  'secondAuthorLastName',
  'lastAnnotatedDate',
];
const variables: Record<TemplateKey, string[]> = {
  fileNameTemplate: [...common, 'shortTitle', 'asin', 'isbn', 'publicationDate'],
  fileTemplate: [
    'highlights',
    'highlightsCount',
    ...common,
    'appLink',
    'asin',
    'isbn',
    'url',
    'imageUrl',
    'pages',
    'publicationDate',
    'publisher',
    'authorUrl',
  ],
  highlightTemplate: [
    'text',
    'note',
    'location',
    'page',
    'appLink',
    'color',
    'createdDate',
    'createdDate | date("DD-MM-YYYY")',
    'id',
    ...common,
  ],
};

// The saved template, editor draft and active template have separate lifetimes.
// Navigating between panels keeps a draft without changing what sync will write.
export class TemplateEditor {
  key: TemplateKey = 'fileNameTemplate';
  private drafts: Partial<Record<TemplateKey, string>> = {};
  private error?: HTMLElement;
  private save?: ButtonComponent;

  preview(settings: Settings): Settings {
    const code = this.drafts[this.key];
    return code === undefined ? settings : withTemplate(settings, this.key, code);
  }

  validate(message: string): void {
    this.error.setText(message);
    this.save.setDisabled(!!message);
  }

  clear(key: TemplateKey): void {
    delete this.drafts[key];
  }

  display(
    parent: HTMLElement,
    update: () => void,
    refresh: () => void,
    simple: (k: TemplateKey) => void
  ): void {
    const selected = this.key;
    const state = get(settingsStore);
    const active = state[selected];
    const saved = state.inactiveTemplates[selected];
    const starter = resolveTemplates({ ...state, [selected]: undefined })[selected];
    parent.createEl('h3', { text: 'Templates' });
    const tabs = parent.createDiv({ cls: 'ks-types' });
    for (const key of Object.keys(labels) as TemplateKey[]) {
      const tab = button(tabs, labels[key], () => {
        this.key = key;
        update();
      });
      tab.dataset.template = key;
      tab.setAttribute('aria-pressed', String(selected === key));
    }
    const mode = parent.createDiv({ cls: 'ks-mode' });
    const intro = mode.createDiv();
    intro.createEl('strong', {
      text: active ? 'Custom template active' : 'Simple settings active',
    });
    intro.createEl('small', {
      text: active
        ? 'Switch back and keep your saved template for later.'
        : saved
        ? 'Your previous template is saved below.'
        : 'Customise the example below to create your own template.',
    });
    if (active)
      button(mode, 'Use simple settings', () => simple(selected)).addClass('ks-simple');
    const head = parent.createDiv({ cls: 'ks-between' });
    head.createEl('strong', { text: labels[selected] + ' template' });
    const picker = parent.createDiv({ cls: 'ks-variables' });
    picker.hidden = true;
    const code = new TextAreaComponent(parent).setValue(
      this.drafts[selected] ?? active ?? saved ?? starter
    );
    const input = code.inputEl;
    input.addClass('ks-code');
    input.spellcheck = false;
    input.setAttribute('aria-label', labels[selected] + ' template');
    input.rows = selected === 'fileNameTemplate' ? 3 : 9;
    this.error = parent.createEl('small', { cls: 'ks-error', attr: { role: 'alert' } });
    const hints: Record<TemplateKey, string> = {
      fileNameTemplate:
        'Use {{ title }} for the formatted title or {{ longTitle }} for the original. The plugin adds .md.',
      fileTemplate:
        'Include {{ highlights }} where the passages belong. This layout applies to new files.',
      highlightTemplate:
        'Include {{ text }} and add your own separator. Use {{ note }} for personal notes.',
    };
    parent.createEl('small', { text: hints[selected] });
    const actions = parent.createDiv({ cls: 'ks-between' });
    const status = parent.createEl('small', { cls: 'ks-scope' });
    const scope = () =>
      status.setText(
        this.drafts[selected] !== undefined
          ? 'Previewing a draft. Save to use it for future imports.'
          : saved && !active
          ? 'Preview shows simple settings. Edit the code to preview your template.'
          : 'Existing notes and highlights stay as they are.'
      );
    scope();
    const edited = () => {
      this.drafts[selected] = input.value;
      scope();
      refresh();
    };
    code.onChange(edited);
    const search = new TextComponent(picker).setPlaceholder('Search variables');
    search.inputEl.setAttribute('aria-label', 'Search variables');
    const list = picker.createDiv();
    const toggle = button(
      head,
      'Variable',
      () => {
        picker.hidden = !picker.hidden;
        toggle.setAttribute('aria-expanded', String(!picker.hidden));
        if (!picker.hidden) search.inputEl.focus();
      },
      'plus'
    );
    toggle.setAttribute('aria-expanded', 'false');
    toggle.addClass('ks-link');
    const tokens = variables[selected].map((name) =>
      button(list, name, () => {
        input.setRangeText(
          '{{ ' + name + ' }}',
          input.selectionStart,
          input.selectionEnd,
          'end'
        );
        picker.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
        input.focus();
        edited();
      })
    );
    search.onChange((text) =>
      tokens.forEach(
        (token) =>
          (token.hidden = !token.textContent.toLowerCase().includes(text.trim().toLowerCase()))
      )
    );
    button(actions, 'Reset code', () => {
      code.setValue(starter);
      edited();
      input.focus();
    }).addClass('ks-link');
    this.save = new ButtonComponent(actions)
      .setButtonText(active ? 'Save changes' : 'Use custom template')
      .setCta()
      .onClick(() => {
        this.drafts[selected] = input.value;
        refresh();
        if (this.error.textContent) return;
        settingsStore.actions.setTemplate(selected, input.value);
        this.clear(selected);
        update();
        new Notice('Custom ' + labels[selected].toLowerCase() + ' template active.');
      });
  }
}
