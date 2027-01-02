export const fieldLabels = {
  genres: 'Genres',
  rating: 'Rating',
  publicationYear: 'Publication year',
  publisher: 'Publisher',
  pages: 'Page count',
} as const;

export type MetadataField = keyof typeof fieldLabels;
export type MetadataOptions = {
  apple: boolean;
  amazon: boolean;
  fields: Record<MetadataField, boolean>;
  genreFormat: 'property' | 'tags' | 'links';
};

export const allFields = Object.keys(fieldLabels) as MetadataField[];

export function metadataOptions(
  previous: { metadata?: MetadataOptions; downloadBookMetadata?: boolean } | null
): MetadataOptions {
  const saved = previous?.metadata;
  const fields = {} as MetadataOptions['fields'];
  for (const field of allFields) fields[field] = saved?.fields?.[field] !== false;
  return {
    apple: saved ? saved.apple === true : previous == null,
    amazon: saved
      ? saved.amazon === true
      : previous != null && previous.downloadBookMetadata !== false,
    fields,
    genreFormat:
      saved?.genreFormat === 'tags' || saved?.genreFormat === 'links'
        ? saved.genreFormat
        : 'property',
  };
}

export function available(field: MetadataField, options: MetadataOptions): boolean {
  if (field === 'publicationYear') return options.apple || options.amazon;
  return field === 'genres' || field === 'rating' ? options.apple : options.amazon;
}

export function providerLabel({ apple, amazon }: MetadataOptions): string {
  return apple
    ? amazon
      ? 'Apple Books and Amazon'
      : 'Apple Books'
    : amazon
    ? 'Amazon'
    : 'Off';
}
