import { get } from 'svelte/store';

import { english } from '~/languages/english';
import { french } from '~/languages/french';
import { japaneseNotebookDate } from '~/languages/japanese';
import { polish } from '~/languages/polish';
import { settingsStore } from '~/store';

type DateParser = (text: string) => Date;

function marketplace(
  name: string,
  hostname: string,
  kindleReaderUrl: string,
  ...preferred: DateParser[]
) {
  const parsers = [...preferred, english.notebookDate];
  return {
    name,
    hostname,
    storefront: hostname,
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

const globalStore = marketplace('Global', 'amazon.com', 'https://read.amazon.com');

export const AmazonRegions = {
  global: globalStore,
  india: marketplace('India', 'amazon.in', 'https://read.amazon.in'),
  japan: marketplace(
    'Japan',
    'amazon.co.jp',
    'https://read.amazon.co.jp',
    japaneseNotebookDate
  ),
  spain: marketplace('Spain', 'amazon.es', 'https://leer.amazon.es'),
  germany: marketplace('Germany/Swiss/Austria', 'amazon.de', 'https://lesen.amazon.de'),
  italy: marketplace('Italy', 'amazon.it', 'https://leggi.amazon.it'),
  UK: marketplace('UK', 'amazon.co.uk', 'https://read.amazon.co.uk'),
  france: marketplace('France', 'amazon.fr', 'https://lire.amazon.fr', french.notebookDate),
  netherlands: marketplace('The Netherlands', 'amazon.nl', 'https://lezen.amazon.nl'),
  // Amazon.pl sells devices. Kindle books and Notebook use the global store.
  poland: {
    ...marketplace(
      'Poland',
      globalStore.hostname,
      globalStore.kindleReaderUrl,
      polish.notebookDate
    ),
    storefront: 'amazon.pl',
  },
  canada: marketplace('Canada', 'amazon.ca', 'https://read.amazon.ca'),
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
