import { AmazonRegions, orderedAmazonRegions } from './amazonRegion';

const cases = [
  ['global', 'amazon.com', 'https://read.amazon.com'],
  ['india', 'amazon.in', 'https://read.amazon.in'],
  ['japan', 'amazon.co.jp', 'https://read.amazon.co.jp'],
  ['spain', 'amazon.es', 'https://leer.amazon.es'],
  ['germany', 'amazon.de', 'https://lesen.amazon.de'],
  ['italy', 'amazon.it', 'https://leggi.amazon.it'],
  ['UK', 'amazon.co.uk', 'https://read.amazon.co.uk'],
  ['france', 'amazon.fr', 'https://lire.amazon.fr'],
  ['netherlands', 'amazon.nl', 'https://lezen.amazon.nl'],
  ['poland', 'amazon.com', 'https://read.amazon.com'],
  ['canada', 'amazon.ca', 'https://read.amazon.ca'],
] as const;
it('preserves all stored region keys', () => {
  expect(orderedAmazonRegions().sort()).toEqual(cases.map(([key]) => key).sort());
});
it.each(cases)('keeps the reader and product origins for %s', (key, host, reader) => {
  const region = AmazonRegions[key];
  expect(region.kindleReaderUrl).toBe(reader);
  expect(region.notebookUrl).toBe(reader + '/notebook');
  expect(region.productUrl('ABC')).toBe('https://' + host + '/dp/ABC');
});

it('shows the Polish storefront even though it shares the global reader', () => {
  expect(AmazonRegions.poland.storefront).toBe('amazon.pl');
});

const localDates = [
  ['japan', '2021年11月15日 月曜日'],
  ['france', 'lundi novembre 15, 2021'],
  ['poland', '15 listopada 2021'],
] as const;

it.each(localDates)('reads local and English notebook dates in %s', (key, localDate) => {
  const region = AmazonRegions[key];
  expect(region.notebookDate(localDate)).toEqual(new Date(2021, 10, 15));
  expect(region.notebookDate('  Monday,  November 15, 2021\n')).toEqual(
    new Date(2021, 10, 15)
  );
  expect(AmazonRegions.global.notebookDate(localDate).getTime()).toBeNaN();
});

it('leaves the date unknown when neither parser recognises it', () => {
  expect(AmazonRegions.japan.notebookDate('Monday February 30, 2021').getTime()).toBeNaN();
});
