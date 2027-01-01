import { get } from 'svelte/store';

import { english } from '~/languages/english';
import { french } from '~/languages/french';
import { japaneseNotebookDate } from '~/languages/japanese';
import { settingsStore } from '~/store';

type DateParser = (text: string) => Date;

function marketplace(
  name: string,
  hostname: string,
  reader: string,
  ...preferred: DateParser[]
) {
  const kindleReaderUrl = 'https://' + reader + '.' + hostname;
  const parsers = [...preferred, english.notebookDate];
  return {
    name,
    hostname,
    kindleReaderUrl,
    notebookUrl: kindleReaderUrl + '/notebook',
    productUrl: (asin: string) => 'https://' + hostname + '/dp/' + asin,
    notebookDate(value: string): Date {
      const text = value.trim().replace(/\s+/g, ' ');
      for (const parse of parsers) {
        const parsed = parse(text);
        if (Number.isFinite(parsed.getTime())) return parsed;
      }
      return new Date(NaN);
    },
  };
}

export const AmazonRegions = {
  global: marketplace('Global', 'amazon.com', 'read'),
  india: marketplace('India', 'amazon.in', 'read'),
  japan: marketplace('Japan', 'amazon.co.jp', 'read', japaneseNotebookDate),
  spain: marketplace('Spain', 'amazon.es', 'leer'),
  germany: marketplace('Germany/Swiss/Austria', 'amazon.de', 'lesen'),
  italy: marketplace('Italy', 'amazon.it', 'leggi'),
  UK: marketplace('UK', 'amazon.co.uk', 'read'),
  france: marketplace('France', 'amazon.fr', 'lire', french.notebookDate),
  netherlands: marketplace('The Netherlands', 'amazon.nl', 'lezen'),
  canada: marketplace('Canada', 'amazon.ca', 'read'),
};
export type AmazonAccount = ReturnType<typeof marketplace>;
export type AmazonAccountRegion = keyof typeof AmazonRegions;

export const currentAmazonRegion = (): AmazonAccount => {
  const selectedRegion = get(settingsStore).amazonRegion;
  return AmazonRegions[selectedRegion];
};

export const orderedAmazonRegions = (): AmazonAccountRegion[] => {
  const keys = Object.keys(AmazonRegions) as AmazonAccountRegion[];

  const regions = keys.filter((key) => key !== 'global');
  return ['global', ...regions.sort((a, b) => a.localeCompare(b))];
};
