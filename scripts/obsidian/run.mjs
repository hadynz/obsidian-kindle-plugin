// Tries the built plugin in the real Obsidian, and saves screenshots.
//
//   npm run build
//   node scripts/obsidian/run.mjs [folder for screenshots] [steps file]
//
// Linux only. Needs `obsidian`, `Xvfb` (see .factory/setup.sh) and Node 22 or newer. Obsidian gets
// a new vault and settings folder each time, both deleted afterwards. The steps file defaults to
// tour.mjs. An optional prepare(plugin) can set up the disposable plugin copy before startup.
// The default export runs the steps and receives the following helpers.
//
//   evaluate(code)            run code in Obsidian's main window, where `app` is; returns its value
//   screenshot(name, window)  save <name>.png; `window` is the start of another window's title
//   openSettings()            this plugin's settings, which open in a window titled "Settings"
//   command(id)               one of this plugin's commands, such as 'kindle-sync'
//   importClippings(file)     a My Clippings import, without the file picker
//   expect(text, seconds)     wait until the main window shows this text, and fail if it never does
//   window(test, seconds)     wait for another window; `test` gets { url, title }. Returns the
//                             window: evaluate(code), screenshot(name), type(text), click(selector)
//                             with a real mouse, url(), isOpen(), close() (stops controlling it)
//   sentToBrowser()           the addresses Obsidian has opened in the system browser instead
//   until(what, check, seconds)   wait until check() returns something
//   openNote(path), closeModals(), closeSettings(), sleep(ms), vault (the vault's folder)
//
// A screenshot is saved whatever is on screen, so `expect` what it should show first.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PLUGIN = 'obsidian-kindle-plugin';
const VAULT_ID = '0123456789abcdef';
// Folders the vault starts with, so that the folder setting has something to list.
const FOLDERS = ['Archive', 'books', 'lit/Highlights/Kindle', 'zebra'];

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '../../dist');
const out = path.resolve(process.argv[2] ?? 'obsidian-screenshots');
const steps = path.resolve(process.argv[3] ?? path.join(here, 'tour.mjs'));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(what, check, seconds = 60) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(250)) {
    const found = await check();
    if (found) return found;
  }
  throw new Error(`Gave up after ${seconds} seconds waiting for ${what}`);
}

/** A DevTools connection to one window. */
async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error('Could not connect to Obsidian'));
  });
  const waiting = new Map();
  let last = 0;
  socket.onmessage = ({ data }) => {
    const { id, method, params, result, error } = JSON.parse(data);
    if (id) {
      const { resolve, reject } = waiting.get(id);
      waiting.delete(id);
      error ? reject(new Error(error.message)) : resolve(result);
    } else if (method === 'Runtime.exceptionThrown') {
      const { exception, text } = params.exceptionDetails;
      console.log('exception in Obsidian:', exception?.description ?? text);
    } else if (method === 'Runtime.consoleAPICalled' && params.type === 'error') {
      console.log('console.error:', ...params.args.map((a) => a.value ?? a.description));
    }
  };
  socket.onclose = () => {
    waiting.forEach(({ reject }) => reject(new Error('The window closed')));
    waiting.clear();
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      if (socket.readyState !== WebSocket.OPEN) return reject(new Error('The window closed'));
      waiting.set(++last, { resolve, reject });
      socket.send(JSON.stringify({ id: last, method, params }));
    });
  return { send, close: () => socket.close() };
}

/** Runs code in a window and returns its value. */
async function run(connection, code) {
  const { result, exceptionDetails } = await connection.send('Runtime.evaluate', {
    expression: `(async () => { ${code} })()`,
    awaitPromise: true,
    returnByValue: true,
  });
  if (exceptionDetails) {
    throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  }
  return result.value;
}

async function capture(connection, name) {
  await sleep(1000); // let animations finish
  const { data } = await connection.send('Page.captureScreenshot', { format: 'png' });
  const file = path.join(out, `${name}.png`);
  fs.writeFileSync(file, Buffer.from(data, 'base64'));
  console.log('saved', file);
}

if (typeof WebSocket === 'undefined') throw new Error('This script needs Node 22 or newer');
if (!fs.existsSync(path.join(dist, 'main.js'))) throw new Error('Run `npm run build` first');

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'obsidian-run-'));
const children = [];
let log = '';

function start(command, args, options) {
  const child = spawn(command, args, options);
  child.on('error', (error) => console.error(`Could not start ${command}: ${error.message}`));
  children.push(child);
  return child;
}

async function main() {
  const vault = path.join(work, 'vault');
  const config = path.join(work, 'config');
  const plugin = path.join(vault, '.obsidian/plugins', PLUGIN);
  FOLDERS.forEach((f) => fs.mkdirSync(path.join(vault, f), { recursive: true }));
  fs.mkdirSync(plugin, { recursive: true });
  fs.mkdirSync(path.join(config, 'obsidian'), { recursive: true });
  for (const file of ['main.js', 'manifest.json', 'styles.css']) {
    fs.copyFileSync(path.join(dist, file), path.join(plugin, file));
  }
  const scenario = await import(pathToFileURL(steps).href);
  await scenario.prepare?.(plugin);
  fs.writeFileSync(
    path.join(vault, '.obsidian/community-plugins.json'),
    JSON.stringify([PLUGIN])
  );
  fs.writeFileSync(
    path.join(config, 'obsidian/obsidian.json'),
    JSON.stringify({ vaults: { [VAULT_ID]: { path: vault, ts: Date.now(), open: true } } })
  );
  fs.mkdirSync(out, { recursive: true });

  // Obsidian opens links with xdg-open. This one, found first, writes them down instead.
  const opened = path.join(work, 'opened-in-browser');
  const bin = path.join(work, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'xdg-open'), `#!/bin/sh\necho "$1" >> '${opened}'\n`, {
    mode: 0o755,
  });

  // Xvfb picks a free display and writes its number to file descriptor 3.
  const screen = start(
    'Xvfb',
    ['-displayfd', '3', '-screen', '0', '1280x900x24', '-nolisten', 'tcp'],
    { stdio: ['ignore', 'ignore', 'ignore', 'pipe'] }
  );
  let display = '';
  screen.stdio[3].on('data', (chunk) => (display += chunk));
  await until('Xvfb', () => display.endsWith('\n'), 15);

  // --no-sandbox: Chromium's own sandbox cannot start in a container without privileges.
  const obsidian = start(
    'obsidian',
    [
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--remote-debugging-port=0',
      `--user-data-dir=${path.join(config, 'obsidian')}`,
    ],
    {
      env: {
        ...process.env,
        DISPLAY: `:${display.trim()}`,
        XDG_CONFIG_HOME: config,
        PATH: `${bin}:${process.env.PATH}`,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  obsidian.stdout.on('data', (chunk) => (log += chunk));
  obsidian.stderr.on('data', (chunk) => (log += chunk));
  const port = await until(
    'Obsidian',
    () => log.match(/listening on ws:\/\/[^:]+:(\d+)/)?.[1]
  );

  const windows = async () => (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const find = (test) => async () =>
    (await windows()).find((w) => w.type === 'page' && test(w));
  const page = await until(
    'the vault',
    find((w) => w.url.startsWith('app://obsidian.md'))
  );
  const main = await connect(page.webSocketDebuggerUrl);
  await main.send('Runtime.enable');

  const evaluate = (code) => run(main, code);

  const o = {
    evaluate,
    sleep,
    vault,
    until,
    screenshot: async (name, title) => {
      if (!title) return capture(main, name);
      const other = await o.window((w) => w.title.startsWith(title));
      await other.screenshot(name);
      other.close();
    },
    window: async (test, seconds = 10) => {
      const { id, webSocketDebuggerUrl } = await until('another window', find(test), seconds);
      const connection = await connect(webSocketDebuggerUrl);
      return {
        evaluate: (code) => run(connection, code),
        bringToFront: () => connection.send('Page.bringToFront'),
        screenshot: (name) => capture(connection, name),
        type: (text) => connection.send('Input.insertText', { text }),
        click: async (selector) => {
          const at = await run(
            connection,
            `const e = [...document.querySelectorAll(${JSON.stringify(selector)})]
              .find((e) => e.offsetParent); if (!e) return null;
            e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect();
            return { x: b.x + b.width / 2, y: b.y + b.height / 2 }`
          );
          if (!at) throw new Error(`Nothing to click matches ${selector}`);
          const mouse = { ...at, button: 'left', clickCount: 1 };
          for (const type of ['mousePressed', 'mouseReleased']) {
            await connection.send('Input.dispatchMouseEvent', { type, ...mouse });
          }
        },
        url: async () => (await windows()).find((w) => w.id === id)?.url,
        isOpen: async () => (await windows()).some((w) => w.id === id),
        close: connection.close,
      };
    },
    sentToBrowser: () =>
      fs.existsSync(opened) ? fs.readFileSync(opened, 'utf8').split('\n').filter(Boolean) : [],
    // Settings moved out of the vault window in recent Obsidian versions.
    settingsWindow: async () => {
      const embedded = await evaluate(
        "return !!document.querySelector('.ks-companion,.ks-back')"
      );
      return o.window((w) => (embedded ? w.id === page.id : w.title.startsWith('Settings')));
    },
    settingsPage: async (settings, name) => {
      const target =
        name === 'Back'
          ? '.ks-back,.setting-page-back-button'
          : '.ks-page .setting-item-name,.mod-navigable .setting-item-name';
      const label = JSON.stringify(name);
      await until(
        name,
        () =>
          settings.evaluate(`
        const item = [...document.querySelectorAll(${JSON.stringify(target)})].find(el =>
          el.offsetWidth && (${label} === 'Back' || el.textContent === ${label}));
        if (!item) return false;
        item.dataset.leavingPage = 'true';
        item.click();
        return true;
      `),
        5
      );
      // Both pages exist while Obsidian slides between them. Wait for the old
      // one to unmount so Back and controls always belong to the new page.
      await until(
        'settings page transition',
        () => settings.evaluate("return !document.querySelector('[data-leaving-page]')"),
        5
      );
    },
    openSettings: () =>
      evaluate(`app.setting.open(); app.setting.openTabById(${JSON.stringify(PLUGIN)})`),
    closeSettings: async () => {
      await evaluate(`app.setting.close()`);
      const open = find((w) => w.title.startsWith('Settings'));
      await until('the settings to close', async () => !(await open()), 10);
    },
    command: async (id) => {
      await o.closeSettings(); // or a modal would open in the settings window
      const ran = await evaluate(
        `return app.commands.executeCommandById(${JSON.stringify(`${PLUGIN}:${id}`)})`
      );
      if (!ran) throw new Error(`No command "${id}"`);
    },
    expect: (text, seconds = 10) =>
      until(
        `"${text}" on screen`,
        () => evaluate(`return document.body.innerText.includes(${JSON.stringify(text)})`),
        seconds
      ),
    importClippings: (file = path.join(here, 'clippings.txt')) =>
      evaluate(
        `await app.plugins.plugins[${JSON.stringify(PLUGIN)}]
          .syncClippings.startSync(new File(
            [${JSON.stringify(fs.readFileSync(file, 'utf8'))}],
            ${JSON.stringify(path.basename(file))}, {type: 'text/plain'}
          ))`
      ),
    openNote: (note) =>
      evaluate(`await app.workspace.getLeaf()
        .openFile(app.vault.getFileByPath(${JSON.stringify(note)}))`),
    closeModals: () =>
      until(
        'modals to close',
        async () => {
          if (!(await evaluate(`return !!document.querySelector('.modal')`))) return true;
          const key = { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 };
          await main.send('Input.dispatchKeyEvent', { type: 'keyDown', ...key });
          await main.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
          return false;
        },
        10
      ),
  };

  await until('the workspace', () => evaluate(`return !!window.app?.workspace?.layoutReady`));
  // A new vault asks whether to trust its plugins.
  await until('the trust question', () =>
    evaluate(`const b = [...document.querySelectorAll('.modal button')]
      .find((b) => b.textContent.startsWith('Trust')); b?.click(); return !!b`)
  );
  await until('the plugin', () =>
    evaluate(`return !!app.plugins.plugins[${JSON.stringify(PLUGIN)}]`)
  );
  await o.closeModals();
  await until(
    'the settings that trusting opens',
    find((w) => w.title.startsWith('Settings')),
    5
  ).catch(() => {}); // not every version opens them
  await o.closeSettings();
  console.log(await evaluate(`return navigator.userAgent.match(/obsidian\\/[\\d.]+/)?.[0]`));

  // Keep fixture titles offline. Metadata scenarios can inject a local catalogue.
  if (!scenario.liveMetadata) {
    await evaluate(
      `app.plugins.plugins[${JSON.stringify(PLUGIN)}].syncManager.catalogue.providers = []`
    );
  }
  await scenario.default(o);
}

let code = 0;
try {
  await main();
} catch (error) {
  code = 1;
  console.error(error);
  if (log) console.error(`--- Obsidian's own output\n${log}`);
} finally {
  for (const child of children.reverse()) {
    if (child.exitCode === null && child.pid) {
      const gone = new Promise((resolve) => child.once('exit', resolve));
      child.kill();
      await Promise.race([gone, sleep(5000).then(() => child.kill('SIGKILL'))]);
    }
  }
  fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(code);
