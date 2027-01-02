import { parseHeading } from './headings';

it('keeps the language of the annotation even when a chapter uses another language', () => {
  expect(parseHeading('Notiz - Location 8 > Seite xiv')).toEqual({
    kind: 'note',
    page: 'xiv',
  });
  expect(parseHeading('Highlight (Gelb) - Seite 11 > Location 99')).toEqual({
    kind: 'highlight',
    location: '99',
  });
});
