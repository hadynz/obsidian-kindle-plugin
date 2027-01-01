import { ee } from '~/eventEmitter';
import type { SyncMode } from '~/models';

export class SyncCancellation {
  private closed = false;
  private generation = 0;
  private startup?: number;

  scheduleStartup(start: () => Promise<void>): void {
    if (this.closed) return;
    window.clearTimeout(this.startup);
    this.startup = window.setTimeout(() => {
      this.startup = undefined;
      if (!this.closed)
        void start().catch((error) => console.error('Error during sync on boot:', error));
    }, 100);
  }

  // A reloaded plugin gets its own module instance. Old callbacks must
  // remain cancelled even after the interrupted operation finishes.
  shutdown(): void {
    this.closed = true;
    window.clearTimeout(this.startup);
    this.cancel();
  }

  get isClosed(): boolean {
    return this.closed;
  }

  capture(): () => boolean {
    const generation = this.generation;
    return () => generation !== this.generation || this.isCancelled;
  }

  private _cancelled = false;
  private _syncedCount = 0;
  private _totalCount = 0;
  private _mode: SyncMode = 'amazon';
  private _active = false;

  get isCancelled(): boolean {
    return this.closed || this._cancelled;
  }

  get totalCount(): number {
    return this._totalCount;
  }

  get isActive(): boolean {
    return this._active;
  }

  start(mode: SyncMode): { cancelled: () => boolean; finish: () => void } {
    if (this.closed || this._active) throw new Error('Sync unavailable.');
    const id = ++this.generation;
    this._cancelled = false;
    this._syncedCount = 0;
    this._totalCount = 0;
    this._mode = mode;
    this._active = true;
    return {
      cancelled: this.capture(),
      finish: () => {
        if (this.generation === id && this._active) this.complete();
      },
    };
  }

  setTotalCount(count: number): void {
    this._totalCount = count;
  }

  incrementSynced(): void {
    this._syncedCount++;
  }

  cancel(): void {
    if (!this._active || this._cancelled) {
      return;
    }
    this._cancelled = true;
    ee.emit('syncCancelRequested');
  }

  complete(): void {
    if (this._cancelled) {
      ee.emit('syncCancelled', {
        syncedCount: this._syncedCount,
        totalCount: this._totalCount,
      });
    }
    this.reset();
  }

  reset(): void {
    this.generation++;
    this._cancelled = false;
    this._syncedCount = 0;
    this._totalCount = 0;
    this._active = false;
  }
}

export const syncCancellation = new SyncCancellation();
