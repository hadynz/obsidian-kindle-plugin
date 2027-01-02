import type { NotebookDates } from './types';

// A weekday can follow the date without a space.
function notebookDate(date: string): Date {
  const fields = /^(\d{4})年(\d{1,2})月(\d{1,2})日/.exec(date);
  if (!fields) return new Date(NaN);
  return window.moment([+fields[1], +fields[2] - 1, +fields[3]]).toDate();
}

export const japanese = { notebookDate } satisfies NotebookDates;
