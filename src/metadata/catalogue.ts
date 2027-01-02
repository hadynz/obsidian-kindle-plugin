import { AmazonRegions } from '~/amazonRegion';
import type { AmazonAccountRegion, Book, BookMetadata } from '~/models';
import { scrapeBookMetadata } from '~/scraper';

import { appleBooks } from './apple';
import type { MetadataOptions } from './options';

type Providers = Pick<MetadataOptions, 'apple' | 'amazon'>;
type Provider = {
  id: keyof Providers;
  interval: number;
  find: (book: Book, region: AmazonAccountRegion) => Promise<BookMetadata | undefined>;
};

const sources: Provider[] = [
  { id: 'apple', interval: 3000, find: appleBooks },
  {
    id: 'amazon',
    interval: 0,
    find: async (book, region) => {
      if (!book.asin) return;
      const result = await scrapeBookMetadata(book, AmazonRegions[region]);
      if (!result) return;
      const year = /\b\d{4}\b/.exec(result.publicationDate ?? '');
      return year ? { ...result, publicationYear: Number(year[0]) } : result;
    },
  },
];

export type Lookup = { value?: BookMetadata; failed: boolean };

// The foreground template pass and background property pass share the same
// rate limit. Reuse successful template lookups once, without persisting text.
export class Catalogue {
  private next = new Map<Provider['id'], number>();
  private prepared = new Map<string, BookMetadata | undefined>();

  constructor(private providers = sources) {}

  async lookup(
    book: Book,
    region: AmazonAccountRegion,
    enabled: Providers,
    valid: () => boolean,
    template = false
  ): Promise<Lookup> {
    let value: BookMetadata | undefined;
    let failed = false;
    for (const source of this.providers) {
      if (!enabled[source.id] || !valid()) continue;
      const key = JSON.stringify([source.id, region, book.asin, book.title, book.author]);
      try {
        let result: BookMetadata | undefined;
        if (!template && this.prepared.has(key)) {
          result = this.prepared.get(key);
          this.prepared.delete(key);
        } else {
          const now = Date.now();
          const start = Math.max(this.next.get(source.id) ?? 0, now);
          this.next.set(source.id, start + source.interval);
          if (start > now)
            await new Promise((resolve) => window.setTimeout(resolve, start - now));
          if (!valid()) break;
          result = await source.find(book, region);
          if (template && valid()) {
            if (this.prepared.size >= 1000) this.prepared.clear();
            this.prepared.set(key, result);
          }
        }
        if (result) value = { ...result, ...value };
      } catch {
        failed = true;
      }
    }
    return { value, failed };
  }

  clear(): void {
    this.prepared.clear();
  }
}
