import type { App } from 'obsidian';

import { ignoredTitle } from '~/ignoredBooks';
import type { Book, KindleFile } from '~/models';
import type { Settings } from '~/store/settingsStore';
import { syncCancellation } from '~/sync/syncCancellation';

import type { Catalogue } from './catalogue';
import { allFields, available, MetadataOptions, providerLabel } from './options';
import { addMetadata, missingProperties } from './properties';

type Config = Pick<
  Settings,
  'metadata' | 'amazonRegion' | 'highlightsFolder' | 'ignoredBooks'
>;
type Outcome = 'matched' | 'failed' | 'unmatched';
type Job = { note: KindleFile; key: string; attempts: number; due: number; outcome?: Outcome };
type Saved = {
  scope: string;
  paused: boolean;
  checked?: number;
  outcomes: Record<string, Outcome>;
};
export type Progress = {
  apple: boolean;
  provider: string;
  total: number;
  completed: number;
  failed: string[];
  unmatched: string[];
  paused: boolean;
  title?: string;
  imageUrl?: string;
  checked?: number;
};

const storageKey = 'obsidian-kindle-plugin:metadata-v1';

function providers(book: Book, options: MetadataOptions) {
  const { genres, rating, publicationYear, publisher, pages } = options.fields;
  return {
    apple: options.apple && (genres || rating || publicationYear),
    amazon:
      options.amazon &&
      /^[A-Z0-9]{10}$/i.test(book.asin ?? '') &&
      (pages || publisher || publicationYear),
  };
}

// The vault remains the queue. Only completed outcomes are checkpointed on
// this device. A job interrupted by quitting is pending again at next launch.
export class MetadataQueue {
  private saved?: Saved;

  get resuming(): boolean {
    return !!this.saved;
  }
  private jobs: Job[] = [];
  private config?: Config;
  private generation = 0;
  private busy = false;
  private closed = false;
  private wake?: number;
  private scan?: number;

  constructor(
    private app: App,
    private library: () => KindleFile[],
    private catalogue: Pick<Catalogue, 'lookup' | 'clear'>,
    private publish: (progress: Progress) => void
  ) {
    try {
      const data = this.app.loadLocalStorage(storageKey) as Saved | null;
      if (
        data &&
        typeof data.scope === 'string' &&
        data.outcomes &&
        typeof data.outcomes === 'object'
      )
        this.saved = data;
    } catch {
      // Continue with in-memory state when local storage is unavailable.
    }
  }

  configure({ metadata, amazonRegion, highlightsFolder, ignoredBooks }: Config): void {
    const old = this.config;
    if (
      old &&
      old.metadata === metadata &&
      old.amazonRegion === amazonRegion &&
      old.highlightsFolder === highlightsFolder &&
      old.ignoredBooks === ignoredBooks
    )
      return;
    this.config = { metadata, amazonRegion, highlightsFolder, ignoredBooks };
    this.generation++;
    this.jobs = [];
    const scope = JSON.stringify([metadata, amazonRegion, highlightsFolder]);
    if (this.saved?.scope !== scope) {
      this.catalogue.clear();
      this.saved = undefined;
    }
    this.report();
    // An upgrade alone must never initiate a library-wide lookup. Only
    // resume an active queue or respond to an explicit provider change.
    if (this.saved || (old && old.metadata !== metadata)) this.schedule();
  }

  schedule = (): void => {
    if (this.closed) return;
    window.clearTimeout(this.scan);
    this.scan = window.setTimeout(() => this.reconcile(), 350);
  };

  private reconcile(): void {
    window.clearTimeout(this.scan);
    const config = this.config;
    if (!config || this.closed) return;
    if (syncCancellation.isActive) {
      this.schedule();
      return;
    }
    const { metadata, amazonRegion, highlightsFolder, ignoredBooks } = config;
    if (!allFields.some((field) => metadata.fields[field] && available(field, metadata)))
      return;
    const ignored = ignoredTitle(ignoredBooks);
    const saved = this.saved ?? {
      scope: JSON.stringify([metadata, amazonRegion, highlightsFolder]),
      paused: false,
      outcomes: {},
    };
    this.saved = saved;
    const prior = new Map(this.jobs.map((job) => [job.key, job]));
    this.jobs = this.library().flatMap((note) => {
      const { book, file } = note;
      const sources = providers(book, metadata);
      if (
        note.damaged ||
        !book.title.trim() ||
        ignored(book.title) ||
        (!sources.amazon && !sources.apple)
      )
        return [];
      const key = JSON.stringify([
        file.path,
        file.stat.ctime,
        book.id,
        book.asin,
        book.title,
        book.author,
      ]);
      const previous = prior.get(key);
      if (previous && previous.note.file === file) return [previous];
      const result = saved.outcomes[key];
      const outcome =
        result === 'failed' || result === 'matched' || result === 'unmatched'
          ? result
          : undefined;
      return [{ note, key, attempts: 0, due: 0, outcome }];
    });
    this.persist();
    this.report();
    this.run();
  }

  pause(paused: boolean): void {
    if (!this.saved) return;
    this.saved.paused = paused;
    this.generation++;
    this.persist();
    this.report();
    this.run();
  }

  refresh(failuresOnly = false): void {
    if (this.closed) return;
    this.generation++;
    if (this.saved) {
      this.saved.paused = false;
      for (const key of Object.keys(this.saved.outcomes)) {
        if (!failuresOnly || this.saved.outcomes[key] === 'failed')
          delete this.saved.outcomes[key];
      }
      this.persist();
    }
    this.catalogue.clear();
    this.jobs = [];
    this.reconcile();
  }

  stop(): void {
    this.closed = true;
    window.clearTimeout(this.wake);
    window.clearTimeout(this.scan);
    this.catalogue.clear();
  }

  private persist(): void {
    try {
      this.app.saveLocalStorage(storageKey, this.saved);
    } catch {
      /* Sync can still finish in memory. */
    }
  }

  private report(current?: Book): void {
    if (this.closed || !this.config) return;
    const { metadata } = this.config;
    const failed: string[] = [],
      unmatched: string[] = [];
    let completed = 0;
    for (const job of this.jobs) {
      if (job.outcome) completed++;
      if (job.outcome === 'failed') failed.push(job.note.book.title);
      if (job.outcome === 'unmatched') unmatched.push(job.note.book.title);
    }
    const book = current ?? this.jobs.find((job) => !job.outcome)?.note.book;
    this.publish({
      apple: metadata.apple,
      provider: providerLabel(metadata),
      total: this.jobs.length,
      completed,
      failed,
      unmatched,
      paused: !!this.saved?.paused,
      title: book?.title,
      imageUrl: book?.imageUrl,
      checked: this.saved?.checked,
    });
  }

  private run(): void {
    window.clearTimeout(this.wake);
    if (this.closed || this.busy || !this.saved || this.saved.paused || !this.config) return;
    const pending = this.jobs.filter((job) => !job.outcome);
    if (!pending.length) return;
    const now = Date.now();
    const job = pending.find((job) => job.due <= now);
    if (!job || syncCancellation.isActive) {
      const delay = job ? 500 : pending.reduce((d, j) => Math.min(d, j.due - now), 60000);
      this.wake = window.setTimeout(() => this.run(), delay);
      return;
    }
    this.busy = true;
    this.report(job.note.book);
    void this.process(job, this.config, this.generation).finally(() => {
      this.busy = false;
      this.report();
      this.run();
    });
  }

  private async process(job: Job, config: Config, generation: number): Promise<void> {
    const { file, book } = job.note;
    const path = file.path;
    const valid = () =>
      !this.closed &&
      generation === this.generation &&
      !syncCancellation.isActive &&
      this.jobs.includes(job) &&
      this.app.vault.getFileByPath(path) === file;
    try {
      if (!valid()) throw Error();
      const result = await this.catalogue.lookup(
        book,
        config.amazonRegion,
        providers(book, config.metadata),
        valid
      );
      if (!valid()) throw Error();
      // A provider may return only a product link or template fields. Count
      // matches against the reader's selection even if the note already has it.
      const matched =
        result.value &&
        Object.keys(missingProperties({}, result.value, config.metadata)).length > 0;
      if (matched) {
        const next = (text: string) =>
          addMetadata(file, text, book, result.value, config.metadata);
        const source = await this.app.vault.read(file);
        if (!valid()) throw Error();
        const updated = next(source);
        if (updated !== source)
          await this.app.vault.process(file, (current) => {
            if (!valid()) throw Error();
            return current === source ? updated : next(current);
          });
      }
      if (result.failed && job.attempts < 2) {
        job.due = Date.now() + 15000 * 2 ** job.attempts;
        job.attempts++;
        return;
      }
      job.outcome = result.failed ? 'failed' : matched ? 'matched' : 'unmatched';
    } catch {
      job.outcome = 'failed';
    }
    if (
      this.closed ||
      generation !== this.generation ||
      syncCancellation.isActive ||
      !this.saved
    ) {
      job.outcome = undefined;
      return;
    }
    this.saved.outcomes[job.key] = job.outcome;
    this.saved.checked = Date.now();
    this.persist();
  }
}
