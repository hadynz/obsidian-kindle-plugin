import type { TFile } from 'obsidian';

import type { KindleFile } from '~/models';
import { splitFrontmatter, writeFrontmatter } from '~/utils/frontmatter';
import { hash } from '~/utils/hash';

export function damagedProperties(file: TFile): Error {
  return new Error(
    'Could not safely repair Kindle properties in ' +
      file.path +
      '. Back up this note, including personal edits. Restore a working copy, or move the note out of the vault and sync again to recreate it.'
  );
}

// Reserve the ASIN during discovery, including for renamed notes. This only
// selects a candidate. It never authorises a write based on a single field.
export function damagedNote(file: TFile, yaml: string): KindleFile {
  const ids = [
    ...yaml.matchAll(/^[ \t]*(?:kindle-)?asin:[ \t]*['"]?([A-Z0-9]{10})['"]?[ \t]*$/gm),
  ];
  if (ids.length !== 1) throw damagedProperties(file);
  const book = { asin: ids[0][1], title: '', author: '' };
  return { file, damaged: true, book, frontmatter: { ...book } };
}

// #407 lost the closing quotes and line breaks after quoted values in
// the 1.x writer's seven fields. Accept that entire shape or leave it alone.
export function recoverHeader(note: KindleFile, text: string): string {
  const { book, file } = note;
  const block = splitFrontmatter(text);
  const lines = block?.yaml.split(/\r?\n/);
  if (!block || !lines || lines.length !== 5 || lines[0] !== 'kindle-sync:') {
    throw damagedProperties(file);
  }
  const identity = `bookId: '${book.id} title: '${book.title} author: ${book.author}`;
  if (
    !book.asin ||
    book.asin !== note.frontmatter.asin ||
    lines[2] !== 'asin: ' + book.asin ||
    !book.title ||
    !book.author ||
    book.id !== hash(book.title) ||
    lines[1].toLowerCase() !== identity.toLowerCase()
  )
    throw damagedProperties(file);

  const details =
    /^lastAnnotatedDate: '(\d{4}-\d{2}-\d{2}) bookImageUrl: '(https:\/\/m\.media-amazon\.com\/images\/I\/[\w+.-]+) highlightsCount: ([1-9]\d{0,8})$/.exec(
      lines[3]
    );
  if (!details || !window.moment(details[1], 'YYYY-MM-DD', true).isValid())
    throw damagedProperties(file);

  // Only prepare the header in memory. Normal sync will verify all block
  // references and commit the repair and any additions in one guarded write.
  note.frontmatter = { ...note.frontmatter, highlightsCount: Number(details[3]) };
  return writeFrontmatter(block.content, {
    'kindle-lastAnnotatedDate': details[1],
    'kindle-bookImageUrl': details[2],
  });
}
