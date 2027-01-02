import type { Book, BookHighlight, BookMetadata, Highlight } from '~/models';
import { parseAuthors, shortenTitle } from '~/utils';

import { generateAppLink } from './utils';

export type AuthorsTemplateVariables = {
  author: string;
  authorsLastNames?: string;
  firstAuthorFirstName?: string;
  firstAuthorLastName?: string;
  secondAuthorFirstName?: string;
  secondAuthorLastName?: string;
};

type CommonTemplateVariables = AuthorsTemplateVariables & {
  lastAnnotatedDate?: string;
  title: string;
  longTitle: string;
};

type FileNameTemplateVariables = CommonTemplateVariables & {
  asin?: string;
  isbn?: string;
  shortTitle: string; // TODO: Eventually deprecate
  publicationDate?: string;
};

type FileTemplateVariables = CommonTemplateVariables & {
  asin?: string;
  url?: string;
  imageUrl?: string;
  appLink?: string | null;
  isbn?: string;
  pages?: string;
  publicationDate?: string;
  publisher?: string;
  authorUrl?: string;
  highlightsCount: number;
  highlights: string;
};

type HighlightTemplateVariables = CommonTemplateVariables & {
  id: string;
  text: string;
  location?: string;
  page?: Highlight['page'];
  note?: Highlight['note'];
  color?: Highlight['color'];
  createdDate?: Date;
  appLink?: string | null;
};

export type TemplateFields = {
  fileTemplate: keyof FileTemplateVariables;
  fileNameTemplate: keyof FileNameTemplateVariables;
  highlightTemplate: keyof HighlightTemplateVariables;
  individualTemplate: keyof HighlightTemplateVariables | 'bookLink' | 'highlight';
};

export const authorsTemplateVariables = (author: string): AuthorsTemplateVariables => {
  const authors = parseAuthors(author);

  let authorsLastNames = authors[0].lastName;

  if (authors.length == 2) {
    authorsLastNames += `-${authors[1].lastName}`;
  } else if (authors.length > 2) {
    authorsLastNames += `_et_al`;
  }

  return {
    author: author,
    authorsLastNames,
    firstAuthorFirstName: authors[0].firstName,
    firstAuthorLastName: authors[0].lastName,
    secondAuthorFirstName: authors[1]?.firstName,
    secondAuthorLastName: authors[1]?.lastName,
  };
};

export const commonTemplateVariables = (book: Partial<Book>): FileNameTemplateVariables => {
  return {
    title: shortenTitle(book.title ?? ''),
    shortTitle: shortenTitle(book.title ?? ''),
    longTitle: book.title ?? '',
    lastAnnotatedDate:
      book.lastAnnotatedDate && Number.isFinite(book.lastAnnotatedDate.getTime())
        ? window.moment(book.lastAnnotatedDate).format('YYYY-MM-DD')
        : undefined,
    ...authorsTemplateVariables(book.author ?? ''),
  };
};

export const fileNameTemplateVariables = (
  book: Partial<Book>,
  metadata: Partial<BookMetadata>
): FileNameTemplateVariables => {
  return {
    publicationDate: metadata?.publicationDate,
    asin: book.asin,
    isbn: metadata?.isbn,
    ...commonTemplateVariables(book),
  };
};

export const highlightTemplateVariables = (
  highlight: Highlight,
  book: Book
): HighlightTemplateVariables => {
  return {
    ...highlight,
    ...commonTemplateVariables(book),
    appLink: generateAppLink(book.asin, highlight),
  };
};

export const fileTemplateVariables = (
  entry: BookHighlight,
  renderedHighlights: string
): FileTemplateVariables => {
  const { book, highlights, metadata } = entry;

  return {
    ...commonTemplateVariables(book),
    asin: book.asin,
    url: book.url,
    imageUrl: book.imageUrl,
    appLink: generateAppLink(book.asin),
    isbn: metadata?.isbn,
    pages: metadata?.pages,
    publicationDate: metadata?.publicationDate,
    publisher: metadata?.publisher,
    authorUrl: metadata?.authorUrl,
    highlightsCount: highlights.length,
    highlights: renderedHighlights,
  };
};
