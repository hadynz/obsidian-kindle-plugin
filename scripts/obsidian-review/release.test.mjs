import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../release.mjs', import.meta.url));

test('raising the minimum applies only to the next release', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'kindle-release-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const run = (...args) =>
    spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' });
  const write = (file, value) => writeFileSync(join(cwd, file), JSON.stringify(value));
  const version = '1.0.0';
  write('manifest.json', { version, minAppVersion: '1.8.7' });
  write('package.json', { version });
  write('package-lock.json', { version, packages: { '': { version } } });
  write('versions.json', { [version]: '0.10.2' });
  writeFileSync(
    join(cwd, 'CHANGELOG.md'),
    `# Changelog

## Unreleased

- Requires Obsidian 1.8.7.

## 1.0.0

- Original release.
`
  );

  assert.equal(run('check').status, 0);
  const blocked = run('notes');
  assert.equal(blocked.status, 1);
  assert.match(blocked.stderr, /Bump the plugin version/);
  assert.equal(run('bump', '1.1.0').status, 0);
  assert.equal(run('check').status, 0);
  assert.equal(run('notes').stdout.trim(), '- Requires Obsidian 1.8.7.');
  assert.deepEqual(JSON.parse(readFileSync(join(cwd, 'versions.json'), 'utf8')), {
    '1.0.0': '0.10.2',
    '1.1.0': '1.8.7',
  });

  write('manifest.json', { version: '1.1.0', minAppVersion: '1.9.0' });
  assert.equal(run('check').status, 1);
  assert.equal(run('notes').status, 1);
});
