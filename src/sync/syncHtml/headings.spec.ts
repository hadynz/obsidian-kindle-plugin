import { parseHeading } from './headings';

it('reads the German chapter and location format from #414', () => {
  expect(parseHeading('Markierung(Gelb) - 1 Kapitel > Position 128')).toEqual({
    kind: 'highlight',
    color: 'yellow',
    location: '128',
  });
});

it('reads mixed-case English labels, plurals and ranges', () => {
  expect(
    parseHeading('higHLIGHT ( BLUE ) - Pages 12 – 13 · Locations: 1,000 — 1,005')
  ).toEqual({
    kind: 'highlight',
    color: 'blue',
    page: '12-13',
    location: '1000-1005',
  });
});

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

it('keeps the passage when a colour is unknown and rejects unknown kinds', () => {
  expect(parseHeading('Markierung (Grün) - Position 4')).toEqual({
    kind: 'highlight',
    location: '4',
  });
  expect(() => parseHeading('Notizbuch - Position 3')).toThrow(
    'Unsupported annotation heading.'
  );
});
