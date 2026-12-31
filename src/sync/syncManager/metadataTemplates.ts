import { nodes, parser } from 'nunjucks';

import type { BookMetadata } from '~/models';
import { DefaultFileNameTemplate, DefaultFileTemplate } from '~/rendering';
import { TrimAllEmptyLinesExtension } from '~/rendering/nunjucks.extensions';

// Match the metadata fields exposed by fileTemplateVariables and fileNameTemplateVariables.
const noteFields: (keyof BookMetadata)[] = [
  'isbn',
  'pages',
  'publicationDate',
  'publisher',
  'authorUrl',
];
const fileNameFields: (keyof BookMetadata)[] = ['publicationDate', 'isbn'];

function referencesMetadata(value: unknown, fields: string[]): boolean {
  if (Array.isArray(value)) return value.some((child) => referencesMetadata(child, fields));
  if (!(value instanceof nodes.Node)) return false;
  const kind: unknown = value.typename;
  if (typeof kind !== 'string') return false;
  if (
    kind === 'Symbol' &&
    'value' in value &&
    typeof value.value === 'string' &&
    fields.includes(value.value)
  )
    return true;

  // Included and inherited templates can receive the current context.
  if (['Include', 'Extends', 'Import', 'FromImport'].includes(kind)) {
    return true;
  }

  // Walk the whole tree, including conditional branches, captured blocks and extension bodies.
  return Object.values(value).some((child: unknown) => referencesMetadata(child, fields));
}

function templateRequiresMetadata(template: string, fields: string[]): boolean {
  try {
    const parsed = parser.parse(template, [new TrimAllEmptyLinesExtension()]);
    return referencesMetadata(parsed, fields);
  } catch {
    // Keep the existing download behavior if we cannot analyze a custom template.
    return true;
  }
}

// One pair of templates typically serves the entire library.
let last: { note: string; filename: string; required: boolean } | undefined;

export function templatesRequireBookMetadata(
  fileTemplate?: string,
  fileNameTemplate?: string
): boolean {
  const note = fileTemplate || DefaultFileTemplate;
  const filename = fileNameTemplate || DefaultFileNameTemplate;
  if (!last || last.note !== note || last.filename !== filename) {
    const required =
      templateRequiresMetadata(note, noteFields) ||
      templateRequiresMetadata(filename, fileNameFields);
    last = { note, filename, required };
  }
  return last.required;
}
