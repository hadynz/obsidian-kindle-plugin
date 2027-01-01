import type { CachedMetadata, TFile } from 'obsidian';

import type { Book } from '~/models';
import { hash } from '~/utils';
import { startLocation, withBlockIds } from '~/utils/highlightIdentity';
import { kindleId } from '~/utils/kindleId';

import { parseNote } from './properties';
import { revision } from './tracking';

export type Conversion = {
  book: Book;
  ids: string[];
  blocks: string[];
  example: string;
  text: string;
};

// A checksum alone cannot identify a passage in a clean note. Only upgrade
// the original single-line Kindle template when both inputs are recoverable.
function upgrade(line: string, id: string): string {
  const match =
    /^(.+) — location: (?:\[([\d–—-]+)\]\(kindle:\/\/book\?[^)]*\)|([\d–—-]+))$/.exec(line);
  const location = match?.[2] ?? match?.[3];
  const linkLocation = /[?&]location=(\d+)/.exec(
    line.substring(line.lastIndexOf(' — location: '))
  )?.[1];
  if (
    !match ||
    !location ||
    (linkLocation && startLocation(linkLocation) !== startLocation(location)) ||
    !/^\d+(?:[-–—]\d+)?$/.test(location) ||
    hash(match[1]) !== id ||
    id === hash('')
  ) {
    throw new Error('Could not verify the original passage and location for an older ID.');
  }
  return withBlockIds([{ id, text: match[1], location }])[0].id;
}

export function convert(
  file: TFile,
  input: string,
  cache: CachedMetadata | null
): Conversion | undefined {
  const note = parseNote(file, input);
  if (!note || note.frontmatter.tracking !== undefined) return;
  const lines = input.split('\n');
  const end = lines.findIndex((line, i) => i > 0 && /^---[ \t]*\r?$/.test(line));
  if (end < 0) throw new Error('Could not verify the end of the properties.');

  const ids: string[] = [];
  const blocks: string[] = [];
  let example: string | undefined;
  for (let i = end + 1; i < lines.length; i++) {
    const line = lines[i];
    const match = kindleId.exec(line);
    if (!match) continue;
    const block = match[1];
    const id = block.slice('ref-'.length);
    const position = cache?.blocks?.[block]?.position;
    if (!position || i < position.start.line || i > position.end.line) {
      throw new Error(
        'Obsidian could not verify a block. Wait for indexing or check the note.'
      );
    }
    const prefix = line.slice(0, match.index);
    ids.push(id.includes('-') ? id : upgrade(prefix, id));
    blocks.push(block);
    example ??= prefix.slice(-100);
    lines[i] = prefix + line.slice(match.index + match[0].length);
  }
  if (
    example === undefined ||
    !ids.length ||
    ids.length !== note.frontmatter.highlightsCount ||
    new Set(ids).size !== ids.length ||
    new Set(blocks).size !== blocks.length
  ) {
    throw new Error('The unique IDs do not match the saved highlight count.');
  }
  // Insert one property without reserializing comments, tags or other YAML.
  const key = revision(note.book, ids);
  lines.splice(1, 0, 'kindle-tracking: ' + key + (lines[0].endsWith('\r') ? '\r' : ''));
  const text = lines.join('\n');
  if (parseNote(file, text)?.frontmatter.tracking !== key) {
    throw new Error('Could not verify the new tracking property.');
  }
  return { book: note.book, ids, blocks, example, text };
}
