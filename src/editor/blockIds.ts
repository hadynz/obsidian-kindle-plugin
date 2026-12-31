import type { Extension, Range } from '@codemirror/state';
import {
  Decoration,
  DecorationSet,
  EditorView,
  ViewPlugin,
  ViewUpdate,
} from '@codemirror/view';
import { editorInfoField, editorLivePreviewField, Plugin } from 'obsidian';
import { get } from 'svelte/store';

import type FileManager from '~/fileManager';
import { settingsStore } from '~/store';

// Only the legacy numeric checksum and the location-aware IDs written by withBlockIds.
// Leave user-defined block references, links and surrounding Markdown untouched.
const kindleId = /(?:^|[ \t])\^(ref-\d{1,5}(?:-(?:l\d+|x)-[a-f0-9]{20}(?:-\d+)?)?)[ \t]*$/;

function hiddenIds(view: EditorView, files: FileManager, plugin: Plugin): DecorationSet {
  const { state, hasFocus } = view;
  if (!state.field(editorLivePreviewField, false)) return Decoration.none;
  const file = state.field(editorInfoField, false)?.file;
  const note = file && files.mapToKindleFile(file);
  if (!note || note.frontmatter.tracking !== undefined) return Decoration.none;

  // Respect Obsidian's parser. In particular, a sample ID in a code fence isn't a block.
  const blocks = plugin.app.metadataCache.getFileCache(file)?.blocks;
  if (!blocks) return Decoration.none;
  const ranges: Range<Decoration>[] = [];
  let previous = -1;
  for (const { from, to } of view.visibleRanges) {
    // The same line may occur in multiple visible ranges around folded content.
    for (let at = Math.max(from, previous + 1); at <= to; ) {
      const line = state.doc.lineAt(at);
      previous = line.to;
      at = line.to + 1;
      const match = kindleId.exec(line.text);
      if (!match || !blocks[match[1]]) continue;
      if (
        hasFocus &&
        state.selection.ranges.some((r) => r.from <= line.to && r.to >= line.from)
      )
        continue;
      ranges.push(Decoration.replace({}).range(line.from + match.index, line.to));
    }
  }
  return Decoration.set(ranges);
}

export function registerBlockIds(plugin: Plugin, files: FileManager): void {
  const hide = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = hiddenIds(view, files, plugin);
      }
      update(update: ViewUpdate): void {
        if (
          update.docChanged ||
          update.selectionSet ||
          update.focusChanged ||
          update.viewportChanged ||
          update.state.field(editorLivePreviewField, false) !==
            update.startState.field(editorLivePreviewField, false)
        ) {
          this.decorations = hiddenIds(update.view, files, plugin);
        }
      }
    },
    { decorations: (plugin) => plugin.decorations }
  );

  // Obsidian reconfigures all open editors when the registered array changes.
  const extensions: Extension[] = get(settingsStore).hideBlockIds ? [hide] : [];
  plugin.registerEditorExtension(extensions);
  plugin.register(
    settingsStore.subscribe(({ hideBlockIds }) => {
      if (hideBlockIds === Boolean(extensions.length)) return;
      extensions.length = 0;
      if (hideBlockIds) extensions.push(hide);
      plugin.app.workspace.updateOptions();
    })
  );
}
