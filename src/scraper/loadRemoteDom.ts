import { BrowserWindow, remote } from 'electron';

import { ee } from '~/eventEmitter';

import { parseHtml } from './parseHtml';

const { BrowserWindow: RemoteBrowserWindow } = remote;

type DomResult = {
  dom: Document;
  didNavigateUrl: string;
};

type LoadRemoteDomOptions = {
  log?: boolean;
  label?: string;
};

export const loadRemoteDom = async (
  targetUrl: string,
  timeout = 0,
  options: LoadRemoteDomOptions = {}
): Promise<DomResult> => {
  const shouldLog = options.log !== false;
  const labelPrefix = options.label ? `${options.label}: ` : '';

  const popup: BrowserWindow = new RemoteBrowserWindow({
    width: 1000,
    height: 600,
    webPreferences: {
      webSecurity: false,
      nodeIntegration: false,
      partition: 'persist:kindle-highlights',
    },
    show: false,
  });

  // Product metadata and logout still need a rendered page. Never leave a
  // hidden window or a sync waiting indefinitely after a navigation failure.
  let deadline: number;
  const load = async (): Promise<DomResult> => {
    await popup.loadURL(targetUrl);
    if (timeout > 0) {
      await new Promise((resolve) => window.setTimeout(resolve, timeout));
    }
    if (popup.isDestroyed()) throw new Error('Amazon window closed.');
    const html = (await popup.webContents.executeJavaScript(
      'document.body.innerHTML'
    )) as string;
    if (shouldLog) ee.emit('syncLog', `${labelPrefix}Page ready`);
    return { dom: parseHtml(html), didNavigateUrl: popup.webContents.getURL() };
  };

  try {
    return await Promise.race([
      load(),
      new Promise<never>((_, reject) => {
        deadline = window.setTimeout(() => reject(new Error('Amazon page timed out.')), 30000);
      }),
    ]);
  } finally {
    window.clearTimeout(deadline);
    if (!popup.isDestroyed()) popup.destroy();
  }
};
