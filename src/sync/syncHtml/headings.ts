import { german } from '~/languages/german';

type HeadingRules = {
  normalizeNotebookHeading?: (heading: string) => string;
};

const rules: HeadingRules[] = [german];

// Use the first language rule that changes the heading, leaving unknown or
// English headings unchanged.
export function normalizeHeading(heading: string): string {
  for (const rule of rules) {
    const result = rule.normalizeNotebookHeading?.(heading);
    if (result !== undefined && result !== heading) return result;
  }
  return heading;
}
