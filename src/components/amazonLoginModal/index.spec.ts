import { EventEmitter } from 'events';

import { ee } from '~/eventEmitter';
import { settingsStore } from '~/store';

import AmazonLoginModal from '.';

const mockCreateWindow = jest.fn<TestWindow, [unknown]>();
jest.mock('electron', () => ({
  remote: {
    BrowserWindow: jest.fn((options: unknown) => mockCreateWindow(options)),
    getCurrentWindow: jest.fn(),
  },
}));
jest.mock('~/amazonRegion', () => ({
  currentAmazonRegion: () => ({
    kindleReaderUrl: 'https://read.amazon.co.jp',
    notebookUrl: 'https://read.amazon.co.jp/notebook',
  }),
}));
jest.mock('~/store', () => ({ settingsStore: { actions: { login: jest.fn() } } }));

const notebookUrl = 'https://read.amazon.co.jp/notebook';

class TestWindow extends EventEmitter {
  webContents = new EventEmitter();
  private destroyed = false;
  loadURL = jest.fn(() => new Promise<void>(() => undefined));
  setTitle = jest.fn();
  show = jest.fn();
  isDestroyed = () => this.destroyed;
  destroy = jest.fn(() => this.close());

  close(): void {
    this.destroyed = true;
    this.emit('closed');
  }

  navigate(url: string): void {
    this.webContents.emit('did-navigate', {}, url);
  }

  failLoad(code: number, isMainFrame = true): void {
    this.webContents.emit('did-fail-load', {}, code, '', notebookUrl, isMainFrame);
  }
}

let window: TestWindow;

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  window = new TestWindow();
  mockCreateWindow.mockReturnValue(window);
});

afterEach(() => {
  ee.emit('syncCancelRequested');
  jest.useRealTimers();
});

function expectCleanup(): void {
  expect(ee.listenerCount('syncCancelRequested')).toBe(0);
  expect(jest.getTimerCount()).toBe(0);
  expect(window.isDestroyed()).toBe(true);
}

it('preserves in-window login and reports success even when loadURL never settles', async () => {
  window.webContents.on('will-navigate', jest.fn());
  const login = new AmazonLoginModal().doLogin();
  expect(mockCreateWindow).toHaveBeenCalledWith(
    expect.objectContaining({
      webPreferences: { partition: 'persist:kindle-highlights' },
    })
  );
  expect(window.webContents.listenerCount('will-navigate')).toBe(0);
  expect(window.loadURL).toHaveBeenCalledWith(notebookUrl);
  window.emit('ready-to-show');
  expect(window.show).toHaveBeenCalledTimes(1);

  window.navigate(notebookUrl);
  window.navigate(notebookUrl);
  await expect(login).resolves.toBe(true);
  expect(settingsStore.actions.login).toHaveBeenCalledTimes(1);
  expect(window.destroy).toHaveBeenCalledTimes(1);
  expectCleanup();
});

it('accepts only the selected HTTPS Kindle Reader origin', async () => {
  const login = new AmazonLoginModal().doLogin();
  for (const url of [
    'not a URL',
    'http://read.amazon.co.jp/notebook',
    'https://read.amazon.co.jp.evil.example/notebook',
    'https://read.amazon.co.jp@evil.example/notebook',
    'https://read.amazon.co.jp:8443/notebook',
    'https://read.amazon.com/notebook',
    'blob:https://read.amazon.co.jp/12345',
  ]) {
    window.navigate(url);
    expect(settingsStore.actions.login).not.toHaveBeenCalled();
  }
  window.navigate(notebookUrl);
  await expect(login).resolves.toBe(true);
  expectCleanup();
});

it('settles a manually closed window without waiting for loadURL', async () => {
  const login = new AmazonLoginModal().doLogin();
  window.close();
  window.navigate(notebookUrl);
  await expect(login).resolves.toBe(false);
  expect(settingsStore.actions.login).not.toHaveBeenCalled();
  expectCleanup();
});

it('cancels a pending load and ignores stale navigation and show events', async () => {
  const login = new AmazonLoginModal().doLogin();
  ee.emit('syncCancelRequested');
  window.navigate(notebookUrl);
  window.emit('ready-to-show');
  await expect(login).resolves.toBe(false);
  expect(settingsStore.actions.login).not.toHaveBeenCalled();
  expect(window.show).not.toHaveBeenCalled();
  expectCleanup();
});

it('times out after five minutes even when loadURL hangs', async () => {
  const login = new AmazonLoginModal().doLogin();
  jest.advanceTimersByTime(5 * 60 * 1000 - 1);
  expect(window.isDestroyed()).toBe(false);
  jest.advanceTimersByTime(1);
  window.navigate(notebookUrl);
  await expect(login).resolves.toBe(false);
  expect(settingsStore.actions.login).not.toHaveBeenCalled();
  expectCleanup();
});

it('ends the attempt after loadURL rejects', async () => {
  window.loadURL.mockRejectedValueOnce(new Error('ERR_INTERNET_DISCONNECTED'));
  await expect(new AmazonLoginModal().doLogin()).resolves.toBe(false);
  expectCleanup();
});

it('ends the attempt after loadURL throws synchronously', async () => {
  window.loadURL.mockImplementationOnce(() => {
    throw new Error('window destroyed');
  });
  await expect(new AmazonLoginModal().doLogin()).resolves.toBe(false);
  expectCleanup();
});

it('ends the attempt on a later main-frame load failure', async () => {
  window.loadURL.mockResolvedValueOnce(undefined);
  const login = new AmazonLoginModal().doLogin();
  await Promise.resolve();
  window.failLoad(-105, false);
  expect(window.isDestroyed()).toBe(false);
  window.failLoad(-105);
  await expect(login).resolves.toBe(false);
  expectCleanup();
});

it('allows navigation after an interrupted load', async () => {
  window.loadURL.mockRejectedValueOnce(new Error('ERR_ABORTED (-3)'));
  const login = new AmazonLoginModal().doLogin();
  window.failLoad(-3);
  await Promise.resolve();
  expect(window.isDestroyed()).toBe(false);
  window.navigate(notebookUrl);
  await expect(login).resolves.toBe(true);
  expectCleanup();
});

it('ends the attempt if the renderer disappears', async () => {
  const login = new AmazonLoginModal().doLogin();
  window.webContents.emit('render-process-gone');
  await expect(login).resolves.toBe(false);
  expectCleanup();
});

it('replaces an abandoned login and ignores its late events', async () => {
  const abandonedWindow = window;
  const abandonedLogin = new AmazonLoginModal().doLogin();
  window = new TestWindow();
  mockCreateWindow.mockReturnValue(window);
  const retry = new AmazonLoginModal().doLogin();
  await expect(abandonedLogin).resolves.toBe(false);
  expect(abandonedWindow.isDestroyed()).toBe(true);
  abandonedWindow.navigate(notebookUrl);
  abandonedWindow.failLoad(-105);
  expect(settingsStore.actions.login).not.toHaveBeenCalled();
  expect(ee.listenerCount('syncCancelRequested')).toBe(1);
  expect(jest.getTimerCount()).toBe(1);
  expect(window.isDestroyed()).toBe(false);
  window.navigate(notebookUrl);
  await expect(retry).resolves.toBe(true);
  expectCleanup();
});
