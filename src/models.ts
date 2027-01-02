import type { TFile } from 'obsidian';

export type Book = {
  // Existing Amazon notes can have only an ASIN.
  id?: string;
  title: string;
  author: string;
  asin?: string;
  url?: string;
  imageUrl?: string;
  lastAnnotatedDate?: Date;
  // Discovery for this run only. Never infer membership from an annotation date.
  amazonSource?: 'notebook' | 'library' | 'both';
};

export const highlightColors = ['pink', 'blue', 'yellow', 'orange'] as const;
export type HighlightColor = (typeof highlightColors)[number];

export type Highlight = {
  id: string;
  text: string;
  location?: string;
  page?: string | null;
  note?: string | null;
  color?: HighlightColor | null;
  createdDate?: Date;
};

export type BookHighlight = {
  book: Book;
  highlights: Highlight[];
  metadata?: BookMetadata;
};

export type BookMetadata = {
  genres?: string[];
  rating?: number;
  ratingCount?: number;
  publicationYear?: number;
  description?: string;
  appleBooksUrl?: string;
  isbn?: string;
  pages?: string;
  publicationDate?: string;
  publisher?: string;
  authorUrl?: string;
};

export type SyncMode = 'amazon' | 'my-clippings' | 'kindle-html';

export type { AmazonAccount, AmazonAccountRegion } from './amazonRegion';

export type HighlightFilename = 'book' | 'location';
export type HighlightLayout = {
  filename: HighlightFilename;
  folder: string;
  inBooks: boolean;
};

export type KindleFrontmatter = {
  highlightLayout?: HighlightLayout;
  tracking?: string;
  bookId?: string;
  title: string;
  author: string;
  asin?: string;
  lastAnnotatedDate?: string | null; // Not set for My Clipping annotations
  bookImageUrl?: string;
  highlightsCount?: number;
};

export type KindleFile = {
  damaged?: boolean;
  file: TFile;
  frontmatter: KindleFrontmatter;
  book: Book;
};
