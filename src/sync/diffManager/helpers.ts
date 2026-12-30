import { createHash } from 'crypto';

import type { Highlight } from '~/models';

import type { DiffResult, RenderedHighlight } from './';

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

export function diffLists(
  remotes: Highlight[],
  renders: RenderedHighlight[],
  byLocation = false
): DiffResult[] {
  const identified = withBlockIds(remotes);
  const blocks = new Map<string, RenderedHighlight[]>();
  for (const block of renders) {
    const bucket = blocks.get(block.highlightId) ?? [];
    bucket.push(block);
    blocks.set(block.highlightId, bucket);
  }

  // Reserve exact matches before considering any old text-only reference.
  // A single legacy block must never swallow two remote annotations.
  const matches = identified.map((h) => blocks.get(h.id)?.pop());
  const legacy = new Map<string, number[]>();
  remotes.forEach((h, index) => {
    if (matches[index] || !blocks.has(h.id)) return;
    const candidates = legacy.get(h.id) ?? [];
    candidates.push(index);
    legacy.set(h.id, candidates);
  });
  for (const [id, candidates] of legacy) {
    const rows = new Set(blocks.get(id));
    // Prefer locations over encounter order, even when a newly added
    // passage comes before the previously imported copy in the book.
    for (const row of rows) {
      if (!row.location) continue;
      const index = candidates.find(
        (i) => !matches[i] && startLocation(remotes[i].location) === row.location
      );
      if (index !== undefined) {
        matches[index] = row;
        rows.delete(row);
      }
    }
    for (const row of rows) {
      const remaining = candidates.filter(
        (i) => !matches[i] && (!row.location || !startLocation(remotes[i].location))
      );
      if (!remaining.length) continue;
      const index =
        remaining.find((i) => {
          const content = remotes[i].text || remotes[i].note;
          return content && row.content?.includes(content);
        }) ?? remaining[0];
      matches[index] = row;
    }
  }

  const additions: DiffResult[] = [];
  let next: RenderedHighlight;
  for (let i = remotes.length - 1; i >= 0; i--) {
    if (matches[i]) next = matches[i];
    else additions.push({ remoteHighlight: identified[i], nextRenderedHighlight: next });
  }
  additions.reverse();
  if (byLocation) {
    // A partial export may omit the later highlight we need to insert before.
    // Both the incoming located rows and the anchors here are in numeric order.
    const anchors = renders
      .filter((r) => r.location)
      .sort((a, b) => Number(a.location) - Number(b.location));
    let index = 0;
    for (const diff of additions) {
      const location = startLocation(diff.remoteHighlight.location);
      if (!location) continue;
      while (index < anchors.length && Number(anchors[index].location) <= Number(location))
        index++;
      const nextLocation = diff.nextRenderedHighlight?.location;
      if (
        anchors[index] &&
        (nextLocation == null || Number(anchors[index].location) < Number(nextLocation))
      ) {
        diff.nextRenderedHighlight = anchors[index];
      }
    }
  }
  return additions;
}
