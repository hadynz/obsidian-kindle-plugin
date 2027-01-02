import type { BookMetadata } from '~/models';
import type { TemplateKey } from '~/store/settingsStore';

import type { TemplateFields } from './renderer/templateVariables';

export const appleFields: (keyof BookMetadata & TemplateFields['fileTemplate'])[] = [
  'genres',
  'rating',
  'ratingCount',
  'description',
  'publicationYear',
  'appleBooksUrl',
];
export const noteFields: (keyof BookMetadata & TemplateFields['fileTemplate'])[] = [
  'isbn',
  'pages',
  'publicationDate',
  'publisher',
  'authorUrl',
];
export const fileNameFields: (keyof BookMetadata & TemplateFields['fileNameTemplate'])[] = [
  'isbn',
  'publicationDate',
];
const common = [
  'title',
  'longTitle',
  'author',
  'authorsLastNames',
  'firstAuthorFirstName',
  'firstAuthorLastName',
  'secondAuthorFirstName',
  'secondAuthorLastName',
  'lastAnnotatedDate',
] as const;
type Tokens = {
  [K in TemplateKey]: (
    | TemplateFields[K]
    | (K extends 'highlightTemplate' | 'individualTemplate'
        ? 'createdDate | date("DD-MM-YYYY")'
        : never)
  )[];
};
const highlightFields: Tokens['highlightTemplate'] = [
  'text',
  'note',
  'location',
  'page',
  'appLink',
  'color',
  'createdDate',
  'createdDate | date("DD-MM-YYYY")',
  'id',
  ...common,
];
export const variables: Tokens = {
  fileNameTemplate: [...common, 'shortTitle', 'asin', ...fileNameFields],
  fileTemplate: [
    'highlights',
    'highlightsCount',
    ...common,
    'appLink',
    ...appleFields,
    'asin',
    'url',
    'imageUrl',
    ...noteFields,
  ],
  highlightTemplate: highlightFields,
  individualTemplate: ['bookLink', 'highlight', ...highlightFields],
};
