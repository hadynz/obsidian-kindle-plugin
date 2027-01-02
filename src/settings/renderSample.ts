import type { BookHighlight, BookMetadata } from '~/models';
import { getRenderers } from '~/rendering';
import { baseEmbed, highlightStem, individualRenderer } from '~/rendering/individual';
import type { Settings, TemplateKey } from '~/store/settingsStore';
import { HighlightIdBlockRefPrefix } from '~/utils/kindleId';

export type Sample = {
  error: string;
  filename?: string;
  md?: string;
  highlight?: { filename: string; md: string };
};

// Validate drafts even when the preview is closed.
export function renderSample(
  entry: BookHighlight,
  settings: Settings,
  editing?: TemplateKey
): Sample {
  try {
    const { fileNameRenderer, fileRenderer } = getRenderers(settings);
    const { book, metadata, highlights } = entry;
    const details: BookMetadata = {};
    if (metadata) {
      const {
        genres,
        rating,
        ratingCount,
        description,
        appleBooksUrl,
        publicationYear,
        isbn,
        pages,
        authorUrl,
        publisher,
        publicationDate,
      } = metadata;
      if (settings.metadata.amazon)
        Object.assign(details, {
          isbn,
          pages,
          authorUrl,
          publisher,
          publicationDate,
          publicationYear,
        });
      if (settings.metadata.apple)
        Object.assign(details, {
          genres,
          rating,
          ratingCount,
          description,
          appleBooksUrl,
          publicationYear,
        });
    }
    const filename = fileNameRenderer.render(book, details);
    const bookPath = 'Books/' + filename;
    const md = fileRenderer.render({ ...entry, metadata: details });
    const draft = editing && settings[editing];
    if (draft !== undefined && !draft.trim())
      throw Error('Enter a template or discard your edits.');
    if (editing === 'fileNameTemplate' && !filename.replace(/\.md$/i, '').trim())
      throw Error('The filename is empty. Try {{ title }}.');
    // A template must also work for existing books that use inline references.
    const validation =
      !settings.includeBlockIds &&
      (editing === 'fileTemplate' || editing === 'highlightTemplate')
        ? getRenderers({ ...settings, includeBlockIds: true }).fileRenderer.render({
            ...entry,
            metadata: details,
          })
        : md;
    if (editing === 'fileTemplate' && !validation.includes(HighlightIdBlockRefPrefix))
      throw Error('Include {{ highlights }} so your passages appear.');
    if (
      editing === 'highlightTemplate' &&
      !highlights.every((h) => validation.includes(HighlightIdBlockRefPrefix + h.id))
    )
      throw Error('Include {{ text }} so sync can identify each highlight.');

    if (
      (settings.individualHighlights || editing === 'individualTemplate') &&
      highlights.length
    ) {
      const folder = settings.highlightsFolder === '/' ? '' : settings.highlightsFolder + '/';
      const note = fileRenderer.renderWithHighlights(
        { ...entry, metadata: details },
        baseEmbed(settings.highlightsFolder)
      );
      const first = highlights[0];
      const stem = highlightStem(
        first,
        book.title,
        settings.highlightFilename,
        settings.appearance.cleanup
      );
      return {
        filename: bookPath,
        md: note,
        error: '',
        highlight: {
          filename: 'Highlights/' + filename.slice(0, -3) + '/' + stem + '.md',
          md: individualRenderer(settings)(book, folder + bookPath, first),
        },
      };
    }
    return { filename: bookPath, md, error: '' };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
