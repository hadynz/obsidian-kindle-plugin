import type { HighlightColor } from '~/models';

export type PositionLabels = {
  page: string;
  location: string;
};

export type NotebookLabels = PositionLabels & {
  highlight: string;
  note: string;
  colors: Record<HighlightColor, string>;
  pages?: string;
  locations?: string;
};

export type NotebookDates = {
  notebookDate: (text: string) => Date;
};
