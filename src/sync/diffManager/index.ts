import type FileManager from '~/fileManager';
import { frontMatterToBook } from '~/fileManager/mappers';
import { damagedProperties } from '~/fileManager/recovery';
import type { Book, Highlight, KindleFile } from '~/models';
import { getRenderers } from '~/rendering';
import { captureImportSettings } from '~/sync/importSettings';
import { sb, StringBuffer } from '~/utils';
import { startLocation, withBlockIds } from '~/utils/highlightIdentity';
import { renderedReference } from '~/utils/kindleId';

import { orderCleanNote } from './cleanNote';
import { diffLists } from './helpers';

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
  private renderedHighlights: RenderedHighlight[] = [];
  private tracked?: Set<string>;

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
    const properties = this.kindleFile.frontmatter;
    if (properties?.tracking !== undefined) {
      const ids = await this.fileManager.tracking.read(
        frontMatterToBook(properties),
        properties
      );
      this.tracked = new Set(ids);
      return;
    }
    this.renderedHighlights = this.parseRenderedHighlights();
    if (
      this.kindleFile.damaged &&
      this.renderedHighlights.length !== properties.highlightsCount
    )
      throw damagedProperties(this.kindleFile.file);
    if (!this.renderedHighlights.length && properties?.highlightsCount !== 0) {
      throw new Error(
        'No block IDs or local import history found. Restore the original Kindle note from backup and retry. No highlights were added.'
      );
    }
  }

  // Only exact modern IDs carry both the original passage digest and
  // location. Repeated annotations at one location count as one signal.
  public matchingLocations(located: Map<string, string>): number {
    const ids = this.tracked ?? this.renderedHighlights.map((h) => h.highlightId);
    const matched = new Set<string>();
    for (const id of ids) {
      const location = located.get(id);
      if (location) matched.add(location);
    }
    return matched.size;
  }

  public importedCount(): number {
    return this.tracked?.size ?? this.renderedHighlights.length;
  }

  public diff(remoteHighlights: Highlight[], byLocation = false): DiffResult[] {
    const tracked = this.tracked;
    if (tracked) {
      // A partial My Clippings export is not evidence that an old passage was deleted.
      return withBlockIds(remoteHighlights)
        .filter((highlight) => !tracked.has(highlight.id))
        .map((remoteHighlight) => ({ remoteHighlight }));
    }
    const additions = diffLists(remoteHighlights, this.renderedHighlights, byLocation);
    if (
      this.kindleFile.damaged &&
      remoteHighlights.length - additions.length !== this.renderedHighlights.length
    )
      throw damagedProperties(this.kindleFile.file);
    return additions;
  }

  private parseRenderedHighlights(): RenderedHighlight[] {
    return this.fileBuffer
      .match(renderedReference)
      .filter((lem): lem is typeof lem & { match: RegExpMatchArray } => lem.match !== null)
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
    diffs: DiffResult[],
    settings = captureImportSettings()
  ): Promise<void> {
    if (this.tracked && this.kindleFile.frontmatter.highlightLayout) {
      const rows = diffs.map((d) => d.remoteHighlight);
      const ids = [...this.tracked, ...rows.map((h) => h.id)];
      return this.fileManager.updateFile(
        this.kindleFile,
        remoteBook,
        this.fileBuffer.toString(),
        ids.length,
        ids,
        { rows, settings }
      );
    }

    if (this.tracked && remoteHighlights.length === this.tracked.size + diffs.length) {
      const ordered = orderCleanNote(
        this.fileBuffer.toString(),
        this.kindleFile.book,
        this.tracked,
        remoteHighlights,
        settings
      );
      if (ordered) {
        return this.fileManager.updateFile(
          this.kindleFile,
          remoteBook,
          ordered.content,
          ordered.ids.length,
          ordered.ids
        );
      }
    }

    // An existing note keeps its own mode even if the new-book preference changed.
    const { highlightRenderer } = getRenderers({
      ...settings,
      includeBlockIds: !this.tracked,
    });

    const insertList = diffs
      .filter(
        (d): d is DiffResult & { nextRenderedHighlight: RenderedHighlight } =>
          d.nextRenderedHighlight !== undefined
      )
      .map((d) => ({
        line: d.nextRenderedHighlight.line,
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

    const ids = this.tracked && [...this.tracked, ...diffs.map((d) => d.remoteHighlight.id)];
    await this.fileManager.updateFile(
      this.kindleFile,
      remoteBook,
      modifiedFileContents,
      ids?.length ??
        Math.max(remoteHighlights.length, this.renderedHighlights.length + diffs.length),
      ids
    );
  }
}
