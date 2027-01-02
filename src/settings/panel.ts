import { ItemView, Notice, Plugin, WorkspaceLeaf } from 'obsidian';
import { get } from 'svelte/store';

import { settingsStore } from '~/store';
import type { TemplateKey } from '~/store/settingsStore';

import { labels, TemplateEditor } from './editor';
import type { Row } from './navigation';
import { Preview } from './preview';
import { renderSample } from './renderSample';
import { button } from './ui';

const viewType = 'kindle-settings-preview';

class PreviewView extends ItemView {
  constructor(leaf: WorkspaceLeaf, private closed: () => void) {
    super(leaf);
    this.icon = 'book-open';
  }
  getViewType(): string {
    return viewType;
  }
  getDisplayText(): string {
    return 'Kindle preview';
  }
  protected onClose(): Promise<void> {
    this.closed();
    return super.onClose();
  }
}

// The home page and four sections share one preview. During Obsidian's slide
// animation the incoming row can mount before the previous row is disposed.
export class PreviewPanel {
  private preview: Preview;
  private inline = false;
  private expanded = false;
  private leaf?: WorkspaceLeaf;
  private refresh?: () => void;
  private drafts: Partial<Record<TemplateKey, string>> = {};
  private selected: TemplateKey = 'fileNameTemplate';

  constructor(private plugin: Plugin) {
    this.preview = new Preview(plugin.app);
    plugin.registerView(
      viewType,
      (leaf) =>
        new PreviewView(leaf, () => {
          if (this.leaf !== leaf) return;
          this.leaf = undefined;
          this.preview.clear();
          this.refresh?.();
        })
    );
    plugin.register(() => this.close());
  }

  close(): void {
    this.inline = false;
    this.preview.clear();
    const leaf = this.leaf;
    this.leaf = undefined;
    if (leaf?.view instanceof PreviewView) leaf.detach();
  }

  private async popOut(el: HTMLElement): Promise<void> {
    const win = el.win;
    const bounds = el.closest('.modal')?.getBoundingClientRect();
    const left = win.screenX + (bounds?.left ?? 0);
    const right = left + (bounds?.width ?? win.outerWidth) + 10;
    const width = 600;
    const origin = (win.screen as Screen & { availLeft?: number }).availLeft ?? 0;
    const limit = origin + win.screen.availWidth - width;
    const x = right <= limit ? right : left - width - 10 >= origin ? left - width - 10 : limit;
    try {
      const leaf = this.plugin.app.workspace.openPopoutLeaf({
        x: Math.round(x),
        y: Math.round(win.screenY + (bounds?.top ?? 0)),
        size: { width, height: Math.round(bounds?.height ?? win.outerHeight) },
      });
      this.leaf = leaf;
      await leaf.setViewState({ type: viewType, active: true });
      if (this.leaf !== leaf) {
        if (leaf.view instanceof PreviewView) leaf.detach();
        return;
      }
      this.inline = false;
      if (!(leaf.view instanceof PreviewView)) throw Error('Preview unavailable');
      leaf.view.contentEl.addClass('ks-studio', 'ks-preview');
    } catch {
      this.close();
      this.inline = true;
      new Notice('Could not open a window. Showing the preview in settings.');
    }
    this.refresh?.();
  }

  row(heading: string, templates = false): Row {
    return {
      name: templates ? 'Filename, book and highlight templates' : 'Preview',
      searchable: templates,
      render: ({ settingEl }) => {
        settingEl.empty();
        settingEl.addClass('ks-studio');
        const bar = settingEl.createDiv({ cls: 'ks-between ks-toolbar' });
        bar.createEl('strong', { text: heading });
        const tools = bar.createDiv({ cls: 'ks-tools' });
        const dock = settingEl.createDiv({ cls: 'ks-preview ks-inline' });
        const controls = templates ? settingEl.createDiv({ cls: 'ks-controls' }) : undefined;
        let editor: TemplateEditor | undefined;
        const toggle = button(
          tools,
          '',
          () => {
            if (this.leaf) this.close();
            else this.inline = !this.inline;
            refresh();
          },
          'eye'
        );
        const label = toggle.createSpan();
        const expand = button(tools, '', () => {
          this.expanded = !this.expanded;
          refresh();
        });
        const pop = button(tools, '', () => {
          if (this.leaf) {
            this.close();
            this.inline = true;
            refresh();
          } else {
            pop.disabled = true;
            void this.popOut(settingEl);
          }
        });
        const refresh = () => {
          if (this.refresh !== refresh) return;
          const open = this.inline || !!this.leaf;
          label.setText(open ? 'Hide preview' : 'Preview');
          toggle.setAttribute('aria-expanded', String(open));
          expand.hidden = !this.inline;
          expand.setText(this.expanded ? 'Shrink' : 'Expand');
          pop.disabled = !!this.leaf && !(this.leaf.view instanceof PreviewView);
          pop.setText(this.leaf ? 'Show here' : 'Pop out');
          dock.hidden = !this.inline;
          dock.toggleClass('is-expanded', this.expanded);
          if (!this.inline) dock.empty();
          const target = this.inline
            ? dock
            : this.leaf?.view instanceof PreviewView
            ? this.leaf.view.contentEl
            : undefined;
          if (!target) this.preview.clear();
          if (!target && !editor) return;
          const current = get(settingsStore);
          const settings = editor ? editor.preview(current) : current;
          const sample = renderSample(this.preview.entry, settings, editor?.key);
          editor?.validate(sample.error);
          if (target)
            this.preview.display(
              target,
              settings,
              refresh,
              sample,
              editor?.changed,
              editor?.key === 'individualTemplate'
            );
        };
        this.refresh = refresh;
        if (controls) {
          const render = () => {
            controls.empty();
            const tabs = controls.createDiv({ cls: 'ks-views ks-types' });
            for (const key of Object.keys(labels) as TemplateKey[]) {
              const tab = button(tabs, labels[key], () => {
                this.selected = key;
                render();
                controls.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
              });
              tab.setAttribute('aria-pressed', String(this.selected === key));
            }
            editor = new TemplateEditor(this.selected, this.drafts);
            editor.display(controls, render, refresh);
          };
          render();
        }
        const unsubscribe = settingsStore.subscribe(refresh);
        return () => {
          unsubscribe();
          if (this.refresh === refresh) {
            this.refresh = undefined;
            this.preview.clear();
          }
        };
      },
    };
  }
}
