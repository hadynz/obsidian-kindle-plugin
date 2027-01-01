import { BrowserWindow, remote } from 'electron';

import { currentAmazonRegion } from '~/amazonRegion';
import { ee } from '~/eventEmitter';
import type { AmazonAccount } from '~/models';
import { amazonPartition } from '~/scraper/session';
import { settingsStore } from '~/store';

const { BrowserWindow: RemoteBrowserWindow } = remote;
const LOGIN_TIMEOUT_MS = 5 * 60 * 1000;
const ERR_ABORTED = -3;

export default class AmazonLoginModal {
  private static activeModal: AmazonLoginModal | undefined;

  private modal: BrowserWindow;
  private waitForSignIn: Promise<boolean>;
  private resolvePromise!: (success: boolean) => void;
  private region: AmazonAccount;
  private timeoutId: number;
  private settled = false;
  private started = false;

  constructor(region = currentAmazonRegion()) {
    this.region = region;
    AmazonLoginModal.activeModal?.finish(false);

    this.waitForSignIn = new Promise(
      (resolve: (success: boolean) => void) => (this.resolvePromise = resolve)
    );

    this.modal = new RemoteBrowserWindow({
      parent: remote.getCurrentWindow(),
      width: 450,
      height: 730,
      webPreferences: {
        partition: amazonPartition,
      },
      show: false,
    });

    // Obsidian cancels http(s) navigations in every window it creates and reopens them in the
    // system browser, ejecting the Amazon login flow. Drop that listener on the window we own.
    this.modal.webContents.removeAllListeners('will-navigate');

    // We can only change title after page is loaded since HTML page has its own title
    this.modal.once('ready-to-show', () => {
      if (this.settled) return;
      this.modal.setTitle('Connect your Amazon account to Obsidian');
      this.modal.show();
    });

    // Amazon redirects to the regional Kindle Reader after authentication.
    const reader = new URL(this.region.kindleReaderUrl);
    this.modal.webContents.on('did-navigate', (_event, url) => {
      let destination: URL;
      try {
        destination = new URL(url);
      } catch {
        return;
      }
      if (destination.protocol === reader.protocol && destination.origin === reader.origin) {
        this.finish(true);
      }
    });

    this.modal.webContents.on(
      'did-fail-load',
      (_event, code, _description, _url, isMainFrame) => {
        // Redirects can interrupt a navigation without making the login fail.
        if (isMainFrame && code !== ERR_ABORTED) this.finish(false);
      }
    );
    this.modal.webContents.on('render-process-gone', () => this.finish(false));
    this.modal.once('closed', () => this.finish(false));

    ee.on('syncCancelRequested', this.handleCancelDuringLogin);
    AmazonLoginModal.activeModal = this;
    this.timeoutId = window.setTimeout(() => this.finish(false), LOGIN_TIMEOUT_MS);
  }

  private handleCancelDuringLogin = (): void => this.finish(false);

  private finish(success: boolean): void {
    if (this.settled) return;
    this.settled = true;
    window.clearTimeout(this.timeoutId);
    ee.off('syncCancelRequested', this.handleCancelDuringLogin);
    if (AmazonLoginModal.activeModal === this) AmazonLoginModal.activeModal = undefined;

    if (success) {
      try {
        settingsStore.actions.login();
      } catch {
        success = false;
      }
    }
    this.resolvePromise(success);
    if (!this.modal.isDestroyed()) this.modal.destroy();
  }

  private handleLoadError(error: unknown): void {
    // loadURL may reject when an authentication redirect interrupts the original page load.
    // Genuine load failures must end the attempt, and an interrupted attempt still has a timeout.
    if (typeof error === 'object' && error !== null) {
      if ('code' in error && error.code === 'ERR_ABORTED') return;
      if (
        'message' in error &&
        typeof error.message === 'string' &&
        error.message.includes('ERR_ABORTED')
      )
        return;
    }
    this.finish(false);
  }

  doLogin(): Promise<boolean> {
    if (!this.settled && !this.started) {
      this.started = true;
      try {
        // Sign-in completion is driven by window events; do not wait for the page to load.
        void this.modal
          .loadURL(this.region.notebookUrl)
          .catch((error) => this.handleLoadError(error));
      } catch (error) {
        this.handleLoadError(error);
      }
    }
    return this.waitForSignIn;
  }
}
