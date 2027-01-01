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

export const german = { normalizeLabels, page: 'Seite', location: 'Position' };
