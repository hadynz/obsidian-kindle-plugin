import { setIcon, Setting } from 'obsidian';

// A subset of Obsidian's declarative settings that can also be rendered on 1.8.7.
export type Row = {
  name: string;
  render: (setting: Setting) => void | (() => void);
  visible?: () => boolean;
  searchable?: boolean;
};
export type Page = {
  type: 'page';
  name: string;
  desc: string;
  displayValue: () => string;
  items: Group<Row>[];
};
export type Group<T = Row | Page> = {
  type: 'group';
  heading?: string;
  items: T[];
};

export const group = <T extends (Row | Page)[]>(
  heading: string | undefined,
  ...items: T
): Group<T[number]> => ({
  type: 'group',
  heading,
  items,
});

export const page = (
  name: string,
  desc: string,
  displayValue: () => string,
  ...items: Group<Row>[]
): Page => ({
  type: 'page',
  name,
  desc,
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
  private current?: Page;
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
    const current = this.current;
    let target: HTMLElement | null | undefined;
    if (current) {
      const back = root.createEl('button', { cls: 'ks-back', attr: { 'aria-label': 'Back' } });
      setIcon(back.createSpan(), 'chevron-left');
      back.createSpan({ text: current.name });
      back.onclick = () => {
        this.current = undefined;
        this.show(current.name);
      };
      target = back;
    }
    for (const { heading, items } of current?.items ?? this.home) {
      if (heading) new Setting(root).setName(heading).setHeading();
      for (const item of items) {
        if ('type' in item) {
          const link = root.createEl('button', { cls: 'ks-page' });
          const label = link.createSpan();
          label.createSpan({ cls: 'setting-item-name', text: item.name });
          label.createSpan({ cls: 'setting-item-description', text: item.desc });
          link.createSpan({ cls: 'ks-summary', text: item.displayValue() });
          setIcon(link.createSpan(), 'chevron-right');
          link.onclick = () => {
            this.current = item;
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
