import { monthFirstDate } from './english';

export const french = { notebookDate: (date: string): Date => monthFirstDate(date, 'fr') };
