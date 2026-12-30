import cheerio, { Root } from 'cheerio';
import { BrowserWindow, remote } from 'electron';

import { ee } from '~/eventEmitter';

const { BrowserWindow: RemoteBrowserWindow } = remote;

type DomResult = {
  dom: Root;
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

  const window: BrowserWindow = new RemoteBrowserWindow({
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
  let deadline: ReturnType<typeof setTimeout>;
  const load = async (): Promise<DomResult> => {
    await window.loadURL(targetUrl);
    if (timeout > 0) {
      await new Promise((resolve) => setTimeout(resolve, timeout));
    }
    if (window.isDestroyed()) throw new Error('Amazon window closed.');
    const html = (await window.webContents.executeJavaScript(
      'document.body.innerHTML'
    )) as string;
    if (shouldLog) ee.emit('syncLog', `${labelPrefix}Page ready`);
    return { dom: cheerio.load(html), didNavigateUrl: window.webContents.getURL() };
  };

  try {
    return await Promise.race([
      load(),
      new Promise<never>((_, reject) => {
        deadline = setTimeout(() => reject(new Error('Amazon page timed out.')), 30000);
      }),
    ]);
  } finally {
    clearTimeout(deadline);
    if (!window.isDestroyed()) window.destroy();
  }
};
