import type { NotebookDates, PositionLabels } from './types';

function notebookDate(date: string): Date {
  const text = date.replace(/^\p{L}+,? (?=\d)/u, '').replace(/ r\.$/, '');
  return window.moment(text, ['D MMMM YYYY', 'DD MMMM YYYY'], 'pl', true).toDate();
}

export const polish = {
  notebookDate,
  page: 'Strona',
  location: 'Lokalizacja',
} satisfies PositionLabels & NotebookDates;
