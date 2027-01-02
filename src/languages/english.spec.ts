import { parseHeading } from '~/sync/syncHtml/headings';

import { english } from './english';

it.each(['Monday November 15, 2021', 'Monday, November 15, 2021', 'November 15, 2021'])(
  'reads the notebook date %s',
  (input) => expect(english.notebookDate(input)).toEqual(new Date(2021, 10, 15))
);

it.each(['15, 2021', 'Monday 15, 2021', 'Monday February 30, 2021'])(
  'rejects an incomplete or invalid date %s',
  (input) => expect(english.notebookDate(input).getTime()).toBeNaN()
);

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
