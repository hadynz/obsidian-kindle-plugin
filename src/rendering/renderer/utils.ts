import type { Highlight } from '~/models';

export const trimMultipleLines = (content: string): string => {
  return content.trim().replace(/(\n){3,}/, '\n\n');
};

export const generateAppLink = (bookAsin?: string, highlight?: Highlight): string | null => {
  const asin = bookAsin?.trim();
  if (!asin) {
    return null;
  }

  const params = new URLSearchParams({ action: 'open', asin });
  // Kindle links need a single location. A clippings range links to its start.
  const location = /^(\d+)(?:\s*[-–—]\s*\d+)?$/.exec(highlight?.location?.trim() ?? '')?.[1];
  if (location) {
    params.set('location', location);
  }
  return `kindle://book?${params.toString()}`;
};
