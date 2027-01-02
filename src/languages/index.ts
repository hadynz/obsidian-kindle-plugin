import { english } from './english';
import { french } from './french';
import { german } from './german';
import { japanese } from './japanese';
import { polish } from './polish';
import type { NotebookDates, NotebookLabels, PositionLabels } from './types';

// A marketplace can prefer a date language independently of the labels on a page.
export const languages = { english, german, polish, french, japanese };

const registered = Object.values(languages);
export const positionLabels: readonly PositionLabels[] = registered.flatMap((language) =>
  'page' in language ? [language] : []
);
export const notebookLabels: readonly NotebookLabels[] = registered.flatMap((language) =>
  'highlight' in language ? [language] : []
);

export function notebookDateParser(
  ...preferred: NotebookDates[]
): NotebookDates['notebookDate'] {
  const parsers = [...preferred, languages.english];
  return (value) => {
    const text = value.trim().replace(/\s+/g, ' ');
    for (const language of parsers) {
      const parsed = language.notebookDate(text);
      if (Number.isFinite(parsed.getTime())) return parsed;
    }
    return new Date(NaN);
  };
}
