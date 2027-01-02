import { monthFirstDate } from './dates';
import type { NotebookDates } from './types';

export const french = {
  notebookDate: (date) => monthFirstDate(date, 'fr'),
} satisfies NotebookDates;
