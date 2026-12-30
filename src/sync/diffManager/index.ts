import _ from 'lodash';

import type FileManager from '~/fileManager';
import type { Highlight } from '~/models';
import type { Book, KindleFile } from '~/models';
import { getRenderers } from '~/rendering';
import { HighlightIdBlockRefPrefix } from '~/rendering/renderer';
import { sb, StringBuffer } from '~/utils';

import { diffLists, startLocation } from './helpers';

export type RenderedHighlight = {
  line: number;
  highlightId: string;
  location?: string;
  content?: string;
};

export type DiffResult = {
  remoteHighlight: Highlight;
  nextRenderedHighlight?: RenderedHighlight;
};

export class DiffManager {
  private fileBuffer: StringBuffer;
  private renderedHighlights: RenderedHighlight[];

  public static async create(
    fileManager: FileManager,
    kindleFile: KindleFile
  ): Promise<DiffManager> {
    const manager = new DiffManager(fileManager, kindleFile);
    await manager.load();
    return manager;
  }

  private constructor(private fileManager: FileManager, private kindleFile: KindleFile) {}

  private async load(): Promise<void> {
    const fileContents = await this.fileManager.readFile(this.kindleFile);
    this.fileBuffer = sb(fileContents);
    this.renderedHighlights = this.parseRenderedHighlights();
  }

  public diff(remoteHighlights: Highlight[], byLocation = false): DiffResult[] {
    return diffLists(remoteHighlights, this.renderedHighlights, byLocation);
  }

  private parseRenderedHighlights(): RenderedHighlight[] {
    const needle = _.escapeRegExp(HighlightIdBlockRefPrefix);
    const endsWithRegex = new RegExp(`(?:^|\\s)${needle}([\\w-]+)\\s*$`);

    return this.fileBuffer
      .match(endsWithRegex)
      .filter((lem) => lem.match != null)
      .map((lem) => {
        const location = /[?&]location=(\d+)|location:\s*\[?([\d–—-]+)/i.exec(lem.content);
        return {
          line: lem.line,
          highlightId: lem.match[1],
          location:
            /-l(\d+)-[a-f0-9]{20}(?:-\d+)?$/.exec(lem.match[1])?.[1] ??
            startLocation(location?.[1] ?? location?.[2]),
          content: lem.content,
        };
      });
  }

  public async applyDiffs(
    remoteBook: Book,
    remoteHighlights: Highlight[],
    diffs: DiffResult[]
  ): Promise<void> {
    const highlightRenderer = getRenderers().highlightRenderer;

    const insertList = diffs
      .filter((d) => d.nextRenderedHighlight)
      .map((d) => ({
        line: d.nextRenderedHighlight?.line,
        content: highlightRenderer.render(d.remoteHighlight, this.kindleFile.book),
      }))
      .sort((a, b) => a.line - b.line);

    const appendList = diffs
      .filter((d) => d.nextRenderedHighlight == null)
      .map((d) => highlightRenderer.render(d.remoteHighlight, this.kindleFile.book));

    const modifiedFileContents = this.fileBuffer
      .insertLinesAt(insertList)
      .append(appendList)
      .toString();

    await this.fileManager.updateFile(
      this.kindleFile,
      remoteBook,
      modifiedFileContents,
      Math.max(remoteHighlights.length, this.renderedHighlights.length + diffs.length)
    );
  }
}
