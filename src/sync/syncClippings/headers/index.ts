import { chinese } from '~/languages/chinese';
import { german } from '~/languages/german';

type HeaderRules = {
  normalizeLabels?: (labels: string) => string;
  normalizeDate?: (timestamp: string) => string;
};

const rules: HeaderRules[] = [chinese, german];

// A device can use different languages for labels and dates. Give each
// field to the first rule that changes it, without translating it twice.
function normalizeField(value: string, field: keyof HeaderRules): string {
  for (const rule of rules) {
    const result = rule[field]?.(value);
    if (result !== undefined && result !== value) return result;
  }
  return value;
}

export function normalizeHeader(header: string): string {
  const separator = header.lastIndexOf('|');
  if (separator < 0) throw new Error('Missing clipping metadata');

  const labels = header.slice(0, separator).replace(/(\d)\s*[-–—]\s*(?=\d)/g, '$1-');
  const timestamp = header.slice(separator + 1);
  return (
    normalizeField(labels, 'normalizeLabels') +
    '|' +
    normalizeField(timestamp, 'normalizeDate')
  );
}
