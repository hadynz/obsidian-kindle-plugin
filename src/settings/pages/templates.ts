import type { TemplateKey } from '~/store/settingsStore';

import { labels } from '../editor';
import { group, Page, page } from '../navigation';
import type { PreviewPanel } from '../panel';

import { state } from './controls';

const keys = Object.keys(labels) as TemplateKey[];
export function templatesPage(preview: PreviewPanel): Page {
  return page(
    'Templates',
    'Edit filenames, book notes and highlights.',
    () => {
      const count = keys.filter((k) => state()[k]).length;
      return count ? String(count) + ' custom' : 'Built-in';
    },
    group(undefined, preview.row('Custom layouts', true))
  );
}
