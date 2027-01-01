import type { Plugin } from 'obsidian';

import type FileManager from '~/fileManager';
import { settingsStore } from '~/store';

import { registerBlockIds } from './blockIds';

type Decorations = { decorations: number[][] };
let mockEditor: new (view: unknown) => Decorations;

jest.mock('obsidian', () => ({ editorLivePreviewField: 'preview', editorInfoField: 'file' }), {
  virtual: true,
});
jest.mock('@codemirror/view', () => ({
  Decoration: {
    none: [],
    replace: () => ({ range: (from: number, to: number) => [from, to] }),
    set: (ranges: number[][]) => ranges,
  },
  ViewPlugin: {
    fromClass: (editor: typeof mockEditor) => {
      mockEditor = editor;
      return editor;
    },
  },
}));

it('only hides parsed Kindle blocks outside the edited line and detaches on unload', () => {
  let dispose: () => void;
  const updateOptions = jest.fn();
  const cache = { blocks: { 'ref-123': {} } };
  const plugin = {
    app: { metadataCache: { getFileCache: () => cache }, workspace: { updateOptions } },
    registerEditorExtension: jest.fn(),
    register: (fn: () => void) => {
      dispose = fn;
    },
  };
  const note = { frontmatter: {} as { tracking?: string } };
  const files = { mapToKindleFile: () => note };
  const text = 'Quote ^ref-123';
  const line = { from: 0, to: text.length, text };
  const view = {
    state: {
      field: (name: string) => (name === 'preview' ? true : { file: {} }),
      doc: { lineAt: () => line },
      selection: { ranges: [{ from: 0, to: 1 }] },
    },
    hasFocus: false,
    visibleRanges: [line, line],
  };
  settingsStore.actions.setHideBlockIds(true);
  registerBlockIds(plugin as unknown as Plugin, files as unknown as FileManager);
  expect(new mockEditor(view).decorations).toEqual([[5, text.length]]);
  view.hasFocus = true;
  expect(new mockEditor(view).decorations).toEqual([]);
  view.hasFocus = false;
  note.frontmatter.tracking = 'local-history';
  expect(new mockEditor(view).decorations).toEqual([]);
  delete note.frontmatter.tracking;
  line.text = 'Quote ^ref-456';
  expect(new mockEditor(view).decorations).toEqual([]);
  settingsStore.actions.setHideBlockIds(false);
  dispose();
  settingsStore.actions.setHideBlockIds(true);
  expect(updateOptions).toHaveBeenCalledTimes(1);
});
