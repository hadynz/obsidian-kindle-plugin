import path from 'path';

import type { Book, BookMetadata, KindleFrontmatter } from '~/models';
import { getRenderers } from '~/rendering';
import type { ImportSettings } from '~/sync/importSettings';

/**
 * Returns a file path for a given book relative to the current Obsidian
 * vault directory.
 */
export const bookFilePath = (
  book: Book,
  metadata: BookMetadata | undefined,
  settings: ImportSettings
): string => {
  const fileName = getRenderers(settings).fileNameRenderer.render(book, metadata);
  return path.join(settings.highlightsFolder, 'Books', fileName);
};

export const bookToFrontMatter = (book: Book, highlightsCount: number): KindleFrontmatter => {
  return {
    bookId: book.id,
    title: book.title,
    author: book.author,
    asin: book.asin,
    lastAnnotatedDate: book.lastAnnotatedDate
      ? window.moment(book.lastAnnotatedDate).format('YYYY-MM-DD')
      : null,
    bookImageUrl: book.imageUrl,
    highlightsCount,
  };
};

export const frontMatterToBook = (frontmatter: KindleFrontmatter): Book => {
  const formats = ['MMM DD, YYYY', 'YYYY-MM-DD'];
  return {
    id: frontmatter.bookId,
    title: frontmatter.title,
    author: frontmatter.author,
    asin: frontmatter.asin,
    lastAnnotatedDate: frontmatter.lastAnnotatedDate
      ? window.moment(frontmatter.lastAnnotatedDate, formats).toDate()
      : undefined,
    imageUrl: frontmatter.bookImageUrl,
  };
};
