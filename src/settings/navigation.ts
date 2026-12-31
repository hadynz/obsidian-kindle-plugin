import { setIcon, Setting } from 'obsidian';

// A subset of Obsidian's declarative settings that can also be rendered on 1.8.7.
export type Row = {
  name: string;
  render: (setting: Setting) => void | (() => void);
  visible?: () => boolean;
  searchable?: boolean;
};
type Page = {
  type: 'page';
  name: string;
  displayValue: () => string;
  items: Group[];
};
export type Group = {
  type: 'group';
  heading?: string;
  items: (Row | Page)[];
};

export const group = (heading: string | undefined, ...items: Group['items']): Group => ({
  type: 'group',
  heading,
  items,
});

export const page = (name: string, displayValue: () => string, ...items: Group[]): Page => ({
  type: 'page',
  name,
  displayValue,
  items,
});

export function row(name: string, setup: Row['render'], visible?: Row['visible']): Row {
  return {
    name,
    visible,
    render: (setting) => {
      setting.setName(name);
      return setup(setting);
    },
  };
}

// Before 1.13 the host only provides a container. Reuse the same definitions,
// including the live values and the cleanup functions for custom renderers.
export class LegacyPages {
  private stack: Page[] = [];
  private cleanup: (() => void)[] = [];

  constructor(private container: HTMLElement, private home: Group[]) {}

  clear(): void {
    for (const dispose of this.cleanup) dispose();
    this.cleanup = [];
  }

  show(focus?: string): void {
    this.clear();
    this.container.empty();
    const root = this.container.createDiv({ cls: 'ks-legacy' });
    const current = this.stack[this.stack.length - 1];
    let target: HTMLElement;
    if (current) {
      const back = root.createEl('button', { cls: 'ks-back', attr: { 'aria-label': 'Back' } });
      setIcon(back.createSpan(), 'chevron-left');
      back.createSpan({ text: current.name });
      back.onclick = () => {
        this.stack.pop();
        this.show(current.name);
      };
      target = back;
    }
    for (const { heading, items } of current?.items ?? this.home) {
      if (heading) new Setting(root).setName(heading).setHeading();
      for (const item of items) {
        if ('type' in item) {
          const link = root.createEl('button', { cls: 'ks-page' });
          link.createSpan({ text: item.name });
          link.createSpan({ cls: 'ks-summary', text: item.displayValue() });
          setIcon(link.createSpan(), 'chevron-right');
          link.onclick = () => {
            this.stack.push(item);
            this.show();
          };
          if (focus === item.name) target = link;
        } else if (!item.visible || item.visible()) {
          const setting = new Setting(root);
          const dispose = item.render(setting);
          if (dispose) this.cleanup.push(dispose);
          if (focus === item.name)
            target = setting.controlEl.querySelector<HTMLElement>(
              'input,select,button,.checkbox-container'
            );
        }
      }
    }
    if (!focus) this.container.scrollTop = 0;
    target?.focus({ preventScroll: true });
  }
}
