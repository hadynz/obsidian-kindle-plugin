import { Environment } from 'nunjucks';
import dateFilter from 'nunjucks-date-filter';

import type { Book, Highlight } from '~/models';
import highlightTemplateWrapper from '~/rendering/templates/highlightTemplateWrapper.njk';
import { HighlightIdBlockRefPrefix } from '~/utils/kindleId';

import type { Appearance } from '../appearance';
import { BlockReferenceExtension } from '../nunjucks.extensions';

import { highlightTemplateVariables } from './templateVariables';
import { trimMultipleLines } from './utils';

dateFilter.setDefaultFormat('DD-MM-YYYY');

export default class HighlightRenderer {
  private nunjucks: Environment;

  constructor(
    private template: string,
    private appearance?: Appearance,
    private includeBlockIds = true
  ) {
    this.nunjucks = new Environment(null, { autoescape: false });
    this.nunjucks.addExtension('BlockRef', new BlockReferenceExtension());
    this.nunjucks.addFilter('date', dateFilter);
  }

  public validate(template: string): boolean {
    try {
      this.nunjucks.renderString(template ?? '', { text: '' });
      return true;
    } catch {
      return false;
    }
  }

  public renderNote(
    template: string,
    bookLink: string,
    highlight: Highlight,
    book: Book
  ): string {
    return this.nunjucks.renderString(template, {
      ...highlightTemplateVariables(highlight, book),
      bookLink,
      highlight: this.render(highlight, book).trim(),
    });
  }

  public render(highlight: Highlight, book: Book): string {
    const templateVariables = highlightTemplateVariables(highlight, book);

    // Only change presentation. Sync hashes the original passage, and notes
    // or titles containing the same punctuation must remain unchanged.
    if (this.appearance?.breaks && templateVariables.text) {
      templateVariables.text = templateVariables.text.replace(
        /([。！？…」』）】])[ \t]+/g,
        '$1\n'
      );
    }

    // Bypass the extension entirely so literal text in a passage is never stripped.
    const highlightTemplate = this.includeBlockIds
      ? highlightTemplateWrapper.replace('{{ content }}', () => this.template)
      : this.template;

    const renderedHighlight = this.nunjucks.renderString(highlightTemplate, templateVariables);

    const content =
      this.appearance && !this.appearance.legacyHighlight
        ? renderedHighlight
        : trimMultipleLines(renderedHighlight);
    if (!this.includeBlockIds) return content;
    // A note-only template can omit {{text}}, leaving the wrapper without
    // an anchor. Keep the rendered note identifiable on subsequent imports.
    const blockRef = HighlightIdBlockRefPrefix + highlight.id;
    if (!highlight.text && highlight.note && content && !content.includes(blockRef)) {
      return content + ' ' + blockRef;
    }
    return content;
  }
}
