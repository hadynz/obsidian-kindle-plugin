import { TFile, TFolder } from 'obsidian';

// Production reads consult both the index and the disk. Keep these separate
// to simulate stale metadata, concurrent edits and failed snapshot writes.
export class MemoryVault {
  readonly files: (TFile & { text: string })[];
  readonly books: TFolder;
  constructor(...texts: string[]) {
    this.files = texts.map((text, i) =>
      Object.assign(new TFile(), { path: 'Books/' + String(i) + '.md', text, extension: 'md' })
    );
    this.books = this.folder(this.files);
  }
  readonly folder = (children: (TFile | TFolder)[]): TFolder =>
    Object.assign(new TFolder(), { children });
  readonly snapshots = new Map<string, string>();
  readonly adapter = {
    exists: (path: string): Promise<boolean> => Promise.resolve(this.snapshots.has(path)),
    mkdir: jest.fn(),
    read: jest.fn((path: string) => Promise.resolve(this.snapshots.get(path))),
    write: jest.fn((path: string, data: string) => {
      this.snapshots.set(path, data);
      return Promise.resolve();
    }),
  };
  readonly vault = {
    adapter: this.adapter,
    createFolder: jest.fn(() => Promise.resolve(this.folder([]))),
    read: jest.fn((file: { text: string }) => Promise.resolve(file.text)),
    getAbstractFileByPath: jest.fn((path: string) =>
      path === 'Books' ? this.books : this.files.find((file) => file.path === path)
    ),
    create: jest.fn((path: string, text: string) => {
      const note = Object.assign(new TFile(), { path, text, extension: 'md' });
      this.files.push(note);
      return Promise.resolve(note);
    }),
    process: jest.fn((file: { text: string }, update: (text: string) => string) => {
      file.text = update(file.text);
      return Promise.resolve(file.text);
    }),
  };
  readonly cache = { getFileCache: jest.fn(() => null) };
}
