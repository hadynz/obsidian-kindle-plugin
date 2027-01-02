import { parseHeading } from '~/sync/syncHtml/headings';

it('reads the German chapter and location format from #414', () => {
  expect(parseHeading('Markierung(Gelb) - 1 Kapitel > Position 128')).toEqual({
    kind: 'highlight',
    color: 'yellow',
    location: '128',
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
