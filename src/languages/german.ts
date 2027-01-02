// Without these labels, the library treats personal notes as passages.
const translations: Record<string, string> = {
  notiz: 'Note',
  markierung: 'Highlight',
  lesezeichen: 'Bookmark',
  seite: 'page',
  position: 'Location',
};

const labelPattern = new RegExp(`\\b(?:${Object.keys(translations).join('|')})\\b`, 'gi');

function normalizeLabels(labels: string): string {
  return labels.replace(labelPattern, (label) => translations[label.toLowerCase()]);
}

const notebookTranslations: Record<string, string> = {
  markierung: 'Highlight',
  notiz: 'Note',
  gelb: 'Yellow',
  rosa: 'Pink',
  blau: 'Blue',
  orange: 'Orange',
  seite: 'Page',
  position: 'Location',
};

const notebookLabelPattern = new RegExp(
  `\\b(?:${Object.keys(notebookTranslations).join('|')})\\b`,
  'gi'
);

function normalizeNotebookHeading(heading: string): string {
  return heading.replace(
    notebookLabelPattern,
    (label) => notebookTranslations[label.toLowerCase()]
  );
}

export const german = {
  normalizeLabels,
  normalizeNotebookHeading,
  page: 'Seite',
  location: 'Position',
};
