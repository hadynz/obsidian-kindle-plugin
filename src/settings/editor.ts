import { ButtonComponent, TextAreaComponent, TextComponent } from 'obsidian';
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
// Navigating between pages keeps a draft without changing what sync will write.
export class TemplateEditor {
  constructor(
    readonly key: TemplateKey,
    private drafts: Partial<Record<TemplateKey, string>>
  ) {}
  private error?: HTMLElement;
  private save?: ButtonComponent;

  get changed(): boolean {
    return this.drafts[this.key] !== undefined;
  }

  preview(settings: Settings): Settings {
    const code = this.drafts[this.key];
    return code === undefined ? settings : withTemplate(settings, this.key, code);
  }

  validate(message: string): void {
    this.error.setText(message);
    this.save.setDisabled(!!message || (!this.changed && !!get(settingsStore)[this.key]));
  }

  display(parent: HTMLElement, update: () => void, refresh: () => void): void {
    const selected = this.key;
    const state = get(settingsStore);
    const active = state[selected];
    const saved = state.inactiveTemplates[selected];
    const starter = resolveTemplates({ ...state, [selected]: undefined })[selected];
    const original = active ?? starter;
    const head = parent.createDiv({ cls: 'ks-between' });
    head.createEl('strong', { text: labels[selected] + ' template' });
    const picker = parent.createDiv({ cls: 'ks-variables' });
    picker.hidden = true;
    const code = new TextAreaComponent(parent).setValue(this.drafts[selected] ?? original);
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
    const scope = {
      fileNameTemplate: 'Filenames follow your Library settings until you use a template.',
      fileTemplate: 'New notes use the built-in layout until you use a template.',
      highlightTemplate: 'Highlights follow your formatting choices until you use a template.',
    };
    const edited = () => {
      if (input.value === original) delete this.drafts[selected];
      else this.drafts[selected] = input.value;
      discard.hidden = !this.changed;
      if (alternative) alternative.hidden = this.changed;
      status.setText(
        this.changed
          ? 'Your edits only affect the preview until you save.'
          : active
          ? 'Switching back keeps a copy of your template.'
          : scope[selected]
      );
      refresh();
    };
    code.onChange(edited);
    const search = new TextComponent(picker).setPlaceholder('Search variables');
    search.inputEl.setAttribute('aria-label', 'Search variables');
    const list = picker.createDiv();
    const toggle = button(
      head,
      'Insert variable',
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
    let alternative: HTMLButtonElement;
    if (active) {
      alternative = button(actions, 'Use built-in format', () => {
        settingsStore.actions.setTemplate(selected);
        update();
      });
    } else if (saved) {
      alternative = button(actions, 'Load saved template', () => {
        code.setValue(saved);
        edited();
        input.focus();
      });
    }
    const discard = button(actions, 'Discard edits', () => {
      code.setValue(original);
      edited();
      input.focus();
    });
    this.save = new ButtonComponent(actions)
      .setButtonText(active ? 'Save changes' : 'Use template')
      .setCta()
      .onClick(() => {
        if (this.error.textContent) return;
        delete this.drafts[selected];
        settingsStore.actions.setTemplate(selected, input.value);
        update();
      });
    edited();
  }
}
