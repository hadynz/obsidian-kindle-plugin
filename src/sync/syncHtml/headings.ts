import { english } from '~/languages/english';
import { german } from '~/languages/german';
import type { NotebookLabels } from '~/languages/notebook';
import { HighlightColor, highlightColors } from '~/models';

const languages: NotebookLabels[] = [english, german];

export type Position = { location?: string; page?: string };
export type ParsedHeading = Position &
  ({ kind: 'note' } | { kind: 'highlight'; color?: HighlightColor });

function matches(value: string, label: string, plural?: string): boolean {
  return value === label.toLowerCase() || value === plural?.toLowerCase();
}

// Only labelled fields in the heading's language describe the position.
// A chapter such as "Position 7" in an English export is ordinary text.
function position(header: string, labels: NotebookLabels): Position {
  const parts = header.replace(/(\d)\s*[-–—]\s*(?=\d)/g, '$1-').split(/[>·|]|\s+[-–—]\s+/);
  let location: string | undefined;
  let page: string | undefined;
  for (const part of parts) {
    const field = /^([^\d\s:]+)\s*:?\s*(\d[\d,–—-]*|[ivxlcdm]+)$/i.exec(part.trim());
    if (!field) continue;
    const name = field[1].toLowerCase();
    const value = field[2];
    if (matches(name, labels.page, labels.pages)) page = value;
    if (
      matches(name, labels.location, labels.locations) &&
      /^\d[\d,]*(?:-\d[\d,]*)?$/.test(value)
    ) {
      location = value.replace(/,/g, '');
    }
  }
  return { location, page };
}

export function parseHeading(header: string): ParsedHeading {
  const prefix = /^(\p{L}+)(?=$|[\s(:·|>–—-])(?:\s*\(([^)]*)\))?/u.exec(header);
  const kind = prefix?.[1].toLowerCase();
  for (const labels of languages) {
    if (kind === labels.note.toLowerCase()) {
      return { kind: 'note', ...position(header, labels) };
    }
    if (kind === labels.highlight.toLowerCase()) {
      const name = prefix?.[2]?.trim().toLowerCase();
      const color = highlightColors.find((key) => labels.colors[key].toLowerCase() === name);
      return { kind: 'highlight', color, ...position(header, labels) };
    }
  }
  throw new Error('Unsupported annotation heading.');
}
