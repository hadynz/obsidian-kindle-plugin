import { Book, readMyClippingsFile } from '@hadynz/kindle-clippings';
import fs from 'fs';
import moment from 'moment';

import type { BookHighlight, Highlight } from '~/models';
import { hash } from '~/utils';

import { groupClippings } from './groupClippings';

// The clippings parser expects UTC and can silently misread Chinese dates as other years.
const chineseDate =
  /^(\d{4})年(\d{1,2})月(\d{1,2})日\s*(?:(?:星期|周)[一二三四五六日天])?\s*(?:(上午|下午)\s*(\d{1,2}):(\d{2}):(\d{2}))?$/;

const normalizeMetadataDate = (line: string): string => {
  const separator = line.lastIndexOf('|');
  if (separator < 0 || !line.trimStart().startsWith('-')) return line;
  const field = line
    .slice(separator + 1)
    .trim()
    .replace(/^(?:添加于|Added on)\s*/, '');
  if (!/^\d{4}年/.test(field)) return line;
  const prefix = line.slice(0, separator + 1);
  const parts = chineseDate.exec(field);
  if (!parts) return prefix;

  const [, year, month, day, period, hour, minute, second] = parts;
  if (period && (+hour < 1 || +hour > 12)) return prefix;
  const hours = period ? (+hour % 12) + (period === '下午' ? 12 : 0) : 0;
  const date = moment.utc([
    +year,
    +month - 1,
    +day,
    hours,
    Number(minute || 0),
    Number(second || 0),
  ]);
  return date.isValid() ? prefix + date.toISOString() : prefix;
};

const normalizeClippingDates = (content: string): string => {
  if (!content.includes('年')) return content;
  let nonemptyLines = 0;
  return content
    .split('\n')
    .map((line) => {
      if (line.includes('==========')) nonemptyLines = 0;
      else if (line.trim() && ++nonemptyLines === 2) return normalizeMetadataDate(line);
      return line;
    })
    .join('\n');
};

const toBookHighlight = (book: Book): BookHighlight => {
  return {
    book: {
      id: hash(book.title),
      title: book.title,
      author: book.author,
    },
    highlights: book.annotations
      .filter(
        (entry) =>
          entry.type === 'HIGHLIGHT' || entry.type === 'UNKNOWN' || entry.type === 'NOTE'
      )
      .map(
        (entry): Highlight => ({
          id: hash(entry.content),
          text: entry.content,
          note: entry.note,
          location: entry.location?.display,
          page: entry.page?.display,
          createdDate: entry.createdDate,
        })
      ),
  };
};

export const parseBooks = (file: string): BookHighlight[] => {
  const clippingsFileContent = fs.readFileSync(file, 'utf8');

  const parsedRows = readMyClippingsFile(normalizeClippingDates(clippingsFileContent));
  const books = groupClippings(parsedRows);

  return books.map(toBookHighlight);
};
