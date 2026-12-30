// Tries the built plugin in the real Obsidian, and saves screenshots.
//
//   npm run build
//   node scripts/obsidian/run.mjs [folder for screenshots] [steps file]
//
// Linux only. Needs `obsidian`, `Xvfb` (see .factory/setup.sh) and Node 22 or newer. Obsidian gets
// a new vault and settings folder each time, both deleted afterwards. The steps file defaults to
// tour.mjs. It exports one function, which is given:
//
//   evaluate(code)            run code in Obsidian's main window, where `app` is; returns its value
//   screenshot(name, window)  save <name>.png; `window` is the start of another window's title
//   openSettings()            this plugin's settings, which open in a window titled "Settings"
//   command(id)               one of this plugin's commands, such as 'kindle-sync'
//   importClippings(file)     a My Clippings import, without the file picker
//   expect(text)              wait until the main window shows this text, and fail if it never does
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
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      waiting.set(++last, { resolve, reject });
      socket.send(JSON.stringify({ id: last, method, params }));
    });
  return { send, close: () => socket.close() };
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
  fs.writeFileSync(
    path.join(vault, '.obsidian/community-plugins.json'),
    JSON.stringify([PLUGIN])
  );
  fs.writeFileSync(
    path.join(config, 'obsidian/obsidian.json'),
    JSON.stringify({ vaults: { [VAULT_ID]: { path: vault, ts: Date.now(), open: true } } })
  );
  fs.mkdirSync(out, { recursive: true });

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
      env: { ...process.env, DISPLAY: `:${display.trim()}`, XDG_CONFIG_HOME: config },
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

  const evaluate = async (code) => {
    const { result, exceptionDetails } = await main.send('Runtime.evaluate', {
      expression: `(async () => { ${code} })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails) {
      throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    }
    return result.value;
  };

  const o = {
    evaluate,
    sleep,
    vault,
    screenshot: async (name, window) => {
      await sleep(1000); // let animations finish
      const other =
        window &&
        (await until(
          `window "${window}"`,
          find((w) => w.title.startsWith(window)),
          10
        ));
      const target = other ? await connect(other.webSocketDebuggerUrl) : main;
      const { data } = await target.send('Page.captureScreenshot', { format: 'png' });
      if (other) target.close();
      const file = path.join(out, `${name}.png`);
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
      console.log('saved', file);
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
    expect: (text) =>
      until(
        `"${text}" on screen`,
        () => evaluate(`return document.body.innerText.includes(${JSON.stringify(text)})`),
        10
      ),
    importClippings: (file = path.join(here, 'clippings.txt')) =>
      evaluate(
        `await app.plugins.plugins[${JSON.stringify(PLUGIN)}]
          .syncClippings.startSync(${JSON.stringify(path.resolve(file))})`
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

  await (await import(pathToFileURL(steps).href)).default(o);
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
