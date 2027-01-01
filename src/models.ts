import type { TFile } from 'obsidian';

export type Book = {
  id: string;
  title: string;
  author: string;
  asin?: string;
  url?: string;
  imageUrl?: string;
  lastAnnotatedDate?: Date;
};

export type Highlight = {
  id: string;
  text: string;
  location?: string;
  page?: string;
  note?: string;
  color?: 'pink' | 'blue' | 'yellow' | 'orange';
  createdDate?: Date;
};

export type BookHighlight = {
  book: Book;
  highlights: Highlight[];
  metadata?: BookMetadata;
};

export type BookMetadata = {
  isbn?: string;
  pages?: string;
  publicationDate?: string;
  publisher?: string;
  authorUrl?: string;
};

export type SyncMode = 'amazon' | 'my-clippings' | 'kindle-html';

export type { AmazonAccount, AmazonAccountRegion } from './amazonRegion';

export type KindleFrontmatter = {
  tracking?: string;
  bookId: string;
  title: string;
  author: string;
  asin: string;
  lastAnnotatedDate?: string; // Not set for My Clipping annotations
  bookImageUrl: string;
  highlightsCount: number;
};

export type KindleFile = {
  file: TFile;
  frontmatter: KindleFrontmatter;
  book?: Book;
};
