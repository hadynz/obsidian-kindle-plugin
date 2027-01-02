import type { BookHighlight, Highlight } from '~/models';
import { parseHtml } from '~/scraper/parseHtml';
import { hash } from '~/utils';

import { normalizeHeading } from './headings';

const label = (el?: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

function position(header: string) {
  // Chapter labels may contain numbers. Read only labelled position fields.
  const parts = header
    .replace(/(\d)\s*[-–—]\s*(?=\d)/g, '$1-')
    .split(/[>·|]|\s+[-–—]\s+/)
    .map((part) => part.trim());
  let location: string | undefined;
  let page: string | undefined;
  for (const part of parts) {
    const loc = /^Locations?\s*:?\s*(\d[\d,]*(?:-\d[\d,]*)?)$/i.exec(part);
    if (loc) location = loc[1].replace(/,/g, '');
    const printed = /^Pages?\s*:?\s*(\d[\d,–—-]*|[ivxlcdm]+)$/i.exec(part);
    if (printed) page = printed[1];
  }
  return { location, page };
}

function samePosition(previous: Highlight, current: ReturnType<typeof position>): boolean {
  if (previous.location || current.location) {
    if (!previous.location || !current.location) return false;
    const [start, end] = previous.location.split('-').map(Number);
    const at = Number(current.location);
    return start <= at && at <= (end ?? start);
  }
  return !!previous.page && previous.page === current.page;
}

// A Kindle notebook export contains one book and ordered heading/body pairs.
// Reject a broken pair before saving the book so a note cannot shift to the
// next heading. Read text only, without mounting imported markup in the UI.
export function parseNotebook(html: string): BookHighlight {
  const doc = parseHtml(html);
  doc.querySelectorAll('script, style, noscript, template').forEach((el) => el.remove());
  const titles = doc.querySelectorAll('.bookTitle');
  const title = label(titles[0]);
  if (titles.length !== 1 || !title)
    throw new Error('Expected a Kindle notebook with one book title.');
  const author = label(doc.querySelector('.authors'));
  const highlights: Highlight[] = [];
  let heading: string | undefined;
  let previous: Highlight | undefined;
  for (const field of Array.from(
    doc.querySelectorAll('.sectionHeading, .noteHeading, .noteText')
  )) {
    if (field.classList.contains('sectionHeading')) {
      if (heading) throw new Error('Missing annotation text.');
      previous = undefined;
    } else if (field.classList.contains('noteHeading')) {
      if (heading) throw new Error('Missing annotation text.');
      heading = normalizeHeading(label(field));
      if (!/^(Highlight|Note)\b/i.test(heading))
        throw new Error('Unsupported annotation heading.');
    } else {
      if (!heading) throw new Error('Missing annotation heading.');
      field.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
      const content = field.textContent?.trim();
      if (!content) throw new Error('Empty annotation text.');
      const pos = position(heading);
      if (/^Note\b/i.test(heading)) {
        if (previous && samePosition(previous, pos)) {
          previous.note = content;
        } else {
          highlights.push({ id: hash(''), text: '', note: content, ...pos });
        }
        previous = undefined;
      } else {
        const color = /^Highlight\s*\(\s*(yellow|blue|pink|orange)\s*\)/i.exec(heading)?.[1];
        previous = {
          id: hash(content),
          text: content,
          ...pos,
          color: color?.toLowerCase() as Highlight['color'],
        };
        highlights.push(previous);
      }
      heading = undefined;
    }
  }
  if (heading || !highlights.length) throw new Error('No complete annotations.');
  return { book: { id: hash(title), title, author }, highlights };
}
