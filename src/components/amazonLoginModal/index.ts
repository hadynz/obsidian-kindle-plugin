import { BrowserWindow, remote } from 'electron';

import { currentAmazonRegion } from '~/amazonRegion';
import { ee } from '~/eventEmitter';
import type { AmazonAccount } from '~/models';
import { settingsStore } from '~/store';

const { BrowserWindow: RemoteBrowserWindow } = remote;

// Long enough for 2FA / CAPTCHA, short enough that an abandoned window doesn't block sync forever.
const LOGIN_TIMEOUT_MS = 5 * 60 * 1000;

export default class AmazonLoginModal {
  // Only one login window may exist; a stale one would otherwise keep its own promise pending.
  private static activeModal: BrowserWindow | null = null;

  private modal: BrowserWindow;
  private waitForSignIn: Promise<boolean>;
  private resolvePromise!: (success: boolean) => void;
  private region: AmazonAccount;
  private timeoutId: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.region = currentAmazonRegion();

    this.waitForSignIn = new Promise(
      (resolve: (success: boolean) => void) => (this.resolvePromise = resolve)
    );

    const previous = AmazonLoginModal.activeModal;
    if (previous && !previous.isDestroyed()) {
      previous.destroy();
    }

    this.modal = new RemoteBrowserWindow({
      parent: remote.getCurrentWindow(),
      width: 450,
      height: 730,
      webPreferences: {
        partition: 'persist:kindle-highlights',
      },
      show: false,
    });

    // We can only change title after page is loaded since HTML page has its own title
    this.modal.once('ready-to-show', () => {
      this.modal.setTitle('Connect your Amazon account to Obsidian');
      this.modal.show();
    });

    // If user is on the read.amazon.com url, we can safely assume they are logged in
    this.modal.webContents.on('did-navigate', (_event, url) => {
      if (url.startsWith(this.region.kindleReaderUrl)) {
        this.modal.close();

        settingsStore.actions.login();

        this.resolvePromise(true);
      }
    });

    this.modal.on('closed', () => {
      this.cleanup();
      this.resolvePromise(false);
    });

    ee.on('syncCancelRequested', this.handleCancelDuringLogin);

    AmazonLoginModal.activeModal = this.modal;
  }

  private handleCancelDuringLogin = (): void => {
    if (!this.modal.isDestroyed()) {
      this.modal.close();
    }
  };

  private cleanup(): void {
    ee.off('syncCancelRequested', this.handleCancelDuringLogin);
    if (this.timeoutId !== null) {
      clearTimeout(this.timeoutId);
      this.timeoutId = null;
    }
    if (AmazonLoginModal.activeModal === this.modal) {
      AmazonLoginModal.activeModal = null;
    }
  }

  async doLogin(): Promise<boolean> {
    this.timeoutId = setTimeout(() => {
      console.warn('Kindle: Amazon login timed out');
      this.resolvePromise(false);
      if (!this.modal.isDestroyed()) {
        this.modal.destroy();
      }
    }, LOGIN_TIMEOUT_MS);

    // Not awaited: sign-in completion is driven by window events, and `loadURL` is interrupted
    // (rejects) on successful login as we immediately redirect if user is logged in.
    this.modal.loadURL(this.region.notebookUrl).catch(() => undefined);

    return this.waitForSignIn;
  }
}
