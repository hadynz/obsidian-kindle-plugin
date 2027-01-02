import { get } from 'svelte/store';

import type { Appearance } from '~/rendering/appearance';
import { settingsStore } from '~/store';
import type { Settings, TemplateKey } from '~/store/settingsStore';

import { labels } from '../editor';
import { Row, row } from '../navigation';

export type Refresh = (focus: string) => void;
export const actions = settingsStore.actions;
export const state = (): Settings => get(settingsStore);
export function toggle(
  key: string,
  name: string,
  desc: string,
  read: () => boolean,
  change: (value: boolean) => void,
  visible?: () => boolean
): Row {
  return row(
    name,
    (s) => {
      s.settingEl.dataset.key = key;
      if (desc) s.setDesc(desc);
      s.addToggle((t) => {
        t.setValue(read()).onChange(change);
        t.toggleEl.setAttribute('aria-label', name);
      });
    },
    visible
  );
}

export function choice<K extends 'format' | 'style' | 'personal' | 'separator'>(
  key: K,
  name: string,
  desc: string,
  values: Appearance[K][],
  simple: () => boolean
): Row {
  return row(
    name,
    (s) => {
      s.settingEl.dataset.key = key;
      s.setDesc(desc);
      s.addDropdown((d) => {
        d.selectEl.setAttribute('aria-label', name);
        for (const v of values) d.addOption(v, v === 'Legacy' ? 'Classic (surname-title)' : v);
        d.setValue(state().appearance[key]).onChange((v) =>
          actions.setAppearance({ [key]: v })
        );
      });
    },
    simple
  );
}

export function custom(key: TemplateKey, refresh: Refresh): Row {
  return row(
    labels[key] + ' template',
    (s) => {
      s.setDesc('Edit this format under Templates or switch back and keep a copy.');
      s.addButton((b) =>
        b.setButtonText('Use built-in format').onClick(() => {
          actions.setTemplate(key);
          refresh(
            key === 'fileNameTemplate'
              ? 'Filename'
              : key === 'fileTemplate'
              ? 'Include a metadata section'
              : 'Highlight style'
          );
        })
      );
    },
    () => !!state()[key]
  );
}
