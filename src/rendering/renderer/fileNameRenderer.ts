import nunjucks, { Environment } from 'nunjucks';
import sanitize from 'sanitize-filename';

import type { Book, BookMetadata } from '~/models';

import { Appearance, withoutParentheses } from '../appearance';

import { fileNameTemplateVariables } from './templateVariables';

/**
 * Sanitize a filename for use in Obsidian.
 *
 * sanitize-filename handles OS-level restrictions (?, *, <, >, ", NUL, etc.)
 * but Obsidian has additional forbidden characters: # ^ [ ] |
 * We also replace : and / with " - " so titles like "Deep Work: Rules"
 * become "Deep Work - Rules" instead of silently stripping the separator.
 */
export const sanitizeForObsidian = (fileName: string): string => {
  let result = fileName;

  // Replace meaningful separators with " - " before sanitize-filename strips them
  result = result.replace(/[:/\\]/g, ' - ');

  // Run OS-level sanitization (strips ?, *, <, >, ", |, control chars)
  result = sanitize(result);

  // Strip Obsidian-specific forbidden characters: # ^ [ ]
  result = result.replace(/[#^[\]]/g, '');

  // Collapse multiple consecutive spaces into one and trim
  result = result.replace(/ {2,}/g, ' ').trim();

  return result;
};

export default class FileNameRenderer {
  private nunjucks: Environment;

  constructor(private template: string, private appearance?: Appearance) {
    this.nunjucks = new nunjucks.Environment(null, { autoescape: false });
  }

  public validate(template: string): boolean {
    try {
      this.nunjucks.renderString(template ?? '', {});
      return true;
    } catch {
      return false;
    }
  }

  public render(book: Partial<Book>, metadata: Partial<BookMetadata> = {}): string {
    const templateVariables = fileNameTemplateVariables(book, metadata);

    if (this.appearance) {
      // Preserve the old {{title}} shortening rules for upgraded vaults.
      // {{longTitle}} always exposes the original, even when cleanup is on.
      if (!this.appearance.cleanup) templateVariables.title = book.title ?? '';
      else if (!this.appearance.legacyTitle) {
        templateVariables.title = withoutParentheses(book.title ?? '');
      }
    }

    const rendered = this.nunjucks.renderString(this.template, templateVariables);

    const fileName = sanitizeForObsidian(rendered);

    if (!fileName) throw new Error('The filename template produced an empty filename.');
    return `${fileName}.md`;
  }
}
