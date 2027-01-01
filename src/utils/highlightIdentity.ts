import { createHash } from 'crypto';

import type { Highlight } from '~/models';

// My Clippings can report a range for the same starting location as Amazon.
export function startLocation(location?: string): string | undefined {
  const match = /^(\d+)(?:\s*[-–—]\s*\d+)?$/.exec(location?.trim() ?? '');
  return match?.[1].replace(/^0+(?=\d)/, '');
}

// Keep the old checksum as a prefix. A passage and its attached note share
// an identity, while standalone notes have no passage to identify them by.
export function withBlockIds(highlights: Highlight[]): Highlight[] {
  const occurrences = new Map<string, number>();
  return highlights.map((h) => {
    const location = startLocation(h.location);
    const position = location ? 'l' + location : 'x';
    const identity = [
      h.text ? 'text' : 'note',
      h.text || h.note,
      location ? null : h.location || h.page,
    ];
    const digest = createHash('sha256')
      .update(JSON.stringify(identity))
      .digest('hex')
      .slice(0, 20);
    const key = h.id + '-' + position + '-' + digest;
    const count = (occurrences.get(key) ?? 0) + 1;
    occurrences.set(key, count);
    return { ...h, id: count === 1 ? key : key + '-' + String(count) };
  });
}
