import type { Highlight } from '~/models';
import { startLocation, withBlockIds } from '~/utils/highlightIdentity';

import type { DiffResult, RenderedHighlight } from './';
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
  let next: RenderedHighlight | undefined;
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
