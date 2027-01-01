import { BrowserWindow, remote } from 'electron';

import { ee } from '~/eventEmitter';

import { parseHtml } from './parseHtml';
import { amazonPartition } from './session';

const { BrowserWindow: RemoteBrowserWindow } = remote;

export const loadRemoteDom = async (targetUrl: string, timeout = 0): Promise<Document> => {
  const popup: BrowserWindow = new RemoteBrowserWindow({
    width: 1000,
    height: 600,
    webPreferences: {
      webSecurity: false,
      nodeIntegration: false,
      partition: amazonPartition,
    },
    show: false,
  });

  // Product metadata still needs a rendered page. Never leave a
  // hidden window or a sync waiting indefinitely after a navigation failure.
  let deadline: number | undefined;
  let delay: number | undefined;
  let cancel: (() => void) | undefined;
  const load = async (): Promise<Document> => {
    await popup.loadURL(targetUrl);
    if (timeout > 0) {
      await new Promise((resolve) => {
        delay = window.setTimeout(resolve, timeout);
      });
    }
    if (popup.isDestroyed()) throw new Error('Amazon window closed.');
    const html = (await popup.webContents.executeJavaScript(
      'document.body.innerHTML'
    )) as string;
    return parseHtml(html);
  };

  try {
    return await Promise.race([
      load(),
      new Promise<never>((_, reject) => {
        cancel = () => reject(new Error('Metadata request cancelled.'));
        ee.on('syncCancelRequested', cancel);
        deadline = window.setTimeout(() => reject(new Error('Amazon page timed out.')), 30000);
      }),
    ]);
  } finally {
    if (cancel) ee.off('syncCancelRequested', cancel);
    window.clearTimeout(delay);
    window.clearTimeout(deadline);
    if (!popup.isDestroyed()) popup.destroy();
  }
};
