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
it('shows the Polish storefront and reads both Polish and English dates', () => {
  const region = AmazonRegions.poland;
  expect(region.storefront).toBe('amazon.pl');
  expect(region.notebookDate('czwartek, 29 lutego 2024')).toEqual(new Date(2024, 1, 29));
  expect(region.notebookDate('5 października 2025 r.')).toEqual(new Date(2025, 9, 5));
  expect(region.notebookDate('29 lutego 2023').getTime()).toBeNaN();
  expect(region.notebookDate('March 1, 2024')).toEqual(new Date(2024, 2, 1));
});
it('rejects a non-leap Japanese date and accepts English on the French store', () => {
  expect(AmazonRegions.japan.notebookDate('2023年2月29日').getTime()).toBeNaN();
  expect(AmazonRegions.france.notebookDate('March 1, 2024')).toEqual(new Date(2024, 2, 1));
});
