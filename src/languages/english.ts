import { monthFirstDate } from './dates';
import type { NotebookDates, NotebookLabels } from './types';

export const english = {
  highlight: 'Highlight',
  note: 'Note',
  colors: { pink: 'Pink', blue: 'Blue', yellow: 'Yellow', orange: 'Orange' },
  pages: 'Pages',
  locations: 'Locations',
  page: 'Page',
  location: 'Location',
  notebookDate: (date: string): Date => monthFirstDate(date, 'en'),
} satisfies NotebookLabels & NotebookDates;
