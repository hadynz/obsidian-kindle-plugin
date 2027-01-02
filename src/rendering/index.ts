import type { Settings, TemplateKey } from '~/store/settingsStore';

import bookTemplate from './templates/bookTemplate.njk';
import defaultHighlightTemplate from './templates/defaultHighlightTemplate.njk';
import individualTemplate from './templates/individualTemplate.njk';
import { filenameTemplates, simpleBookTemplate, simpleHighlightTemplate } from './appearance';
import { FileNameRenderer, FileRenderer, HighlightRenderer } from './renderer';

export const DefaultFileNameTemplate = filenameTemplates.Legacy;
export const DefaultFileTemplate = bookTemplate;
export const DefaultHighlightTemplate = defaultHighlightTemplate;

type RenderSettings = Pick<Settings, TemplateKey | 'appearance'> &
  Partial<Pick<Settings, 'includeBlockIds'>>;

// Preview, initial imports and subsequent syncs use the same active templates.
// Inactive templates are deliberately excluded until the user restores one.
export function resolveTemplates(settings: RenderSettings): Record<TemplateKey, string> {
  const { fileNameTemplate, fileTemplate, highlightTemplate, appearance } = settings;
  return {
    fileNameTemplate: fileNameTemplate || filenameTemplates[appearance.format],
    fileTemplate:
      fileTemplate || (appearance.legacyNote ? DefaultFileTemplate : simpleBookTemplate),
    individualTemplate: settings.individualTemplate || individualTemplate,
    highlightTemplate:
      highlightTemplate ||
      (appearance.legacyHighlight
        ? DefaultHighlightTemplate
        : simpleHighlightTemplate(appearance)),
  };
}

export function getRenderers(settings: RenderSettings): {
  fileNameRenderer: FileNameRenderer;
  fileRenderer: FileRenderer;
  highlightRenderer: HighlightRenderer;
} {
  const { fileNameTemplate, fileTemplate, highlightTemplate } = resolveTemplates(settings);
  const { appearance } = settings;
  const highlightRenderer = new HighlightRenderer(
    highlightTemplate,
    settings.highlightTemplate
      ? { ...appearance, legacyHighlight: appearance.legacyCustomHighlight }
      : appearance,
    settings.includeBlockIds
  );
  return {
    fileNameRenderer: new FileNameRenderer(fileNameTemplate, settings.appearance),
    fileRenderer: new FileRenderer(fileTemplate, highlightRenderer),
    highlightRenderer,
  };
}
