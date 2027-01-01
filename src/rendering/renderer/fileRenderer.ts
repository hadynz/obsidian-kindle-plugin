import { Environment } from 'nunjucks';

import type { BookHighlight } from '~/models';

import { TrimAllEmptyLinesExtension } from '../nunjucks.extensions';

import HighlightRenderer from './highlightRenderer';
import { fileTemplateVariables } from './templateVariables';

export default class FileRenderer {
  private nunjucks: Environment;
  private highlightRenderer: HighlightRenderer;

  constructor(private fileTemplate: string, highlightTemplate: string | HighlightRenderer) {
    this.nunjucks = new Environment(null, { autoescape: false });
    this.nunjucks.addExtension('Trim', new TrimAllEmptyLinesExtension());

    this.highlightRenderer =
      typeof highlightTemplate === 'string'
        ? new HighlightRenderer(highlightTemplate)
        : highlightTemplate;
  }

  public validate(template: string): boolean {
    try {
      this.nunjucks.renderString(template ?? '', { text: '' });
      return true;
    } catch {
      return false;
    }
  }

  public render(entry: BookHighlight): string {
    const { book, highlights } = entry;

    const renderedHighlights = highlights
      .map((h) => this.highlightRenderer.render(h, book))
      .join('\n');

    return this.renderWithHighlights(entry, renderedHighlights);
  }

  public renderWithHighlights(entry: BookHighlight, renderedHighlights: string): string {
    const templateVariables = fileTemplateVariables(entry, renderedHighlights);

    return this.nunjucks.renderString(this.fileTemplate, templateVariables);
  }
}
