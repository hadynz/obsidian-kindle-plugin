export function monthFirstDate(date: string, locale: 'en' | 'fr'): Date {
  const withoutWeekday = date.replace(/^[^ ,]+,? (?=[^\d ,]+ \d)/, '');
  const formats = ['MMMM D, YYYY', 'MMMM DD, YYYY', 'MMM D, YYYY', 'MMM DD, YYYY'];
  return window.moment(withoutWeekday, formats, locale, true).toDate();
}

export const english = {
  highlight: 'Highlight',
  note: 'Note',
  colors: { pink: 'Pink', blue: 'Blue', yellow: 'Yellow', orange: 'Orange' },
  pages: 'Pages',
  locations: 'Locations',
  page: 'Page',
  location: 'Location',
  notebookDate: (date: string): Date => monthFirstDate(date, 'en'),
};
