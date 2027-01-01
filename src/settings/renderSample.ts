import type { BookHighlight } from '~/models';
import { getRenderers } from '~/rendering';
import type { Settings, TemplateKey } from '~/store/settingsStore';
import { HighlightIdBlockRefPrefix } from '~/utils/kindleId';

export type Sample = { error: string; filename?: string; md?: string };

// Validate drafts even when the preview is closed.
export function renderSample(
  entry: BookHighlight,
  settings: Settings,
  editing?: TemplateKey
): Sample {
  try {
    const { fileNameRenderer, fileRenderer } = getRenderers(settings);
    const { book, metadata, highlights } = entry;
    const details = settings.downloadBookMetadata ? metadata : undefined;
    const filename = fileNameRenderer.render(book, details);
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

    return { filename, md, error: '' };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
