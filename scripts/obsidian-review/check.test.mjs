import assert from 'node:assert/strict';
import test from 'node:test';
import {
  advisoryFindings,
  checkRanges,
  checkStyles,
  checkTitle,
  installedVersions,
} from './extras.mjs';
import { isBlocking, scanExample } from './scanner.mjs';
import { compareWarnings, countWarnings, levelOf } from './warnings.mjs';

test('the directory rejects unexplained, unpaired and restricted disables', async () => {
  const results = await scanExample(
    '/* eslint-disable @typescript-eslint/no-explicit-any */\nexport const data: any = 1;'
  );
  assert.deepEqual(
    results
      .filter(isBlocking)
      .map((r) => r.ruleId)
      .sort(),
    [
      'eslint-comments/disable-enable-pair',
      'eslint-comments/no-restricted-disable',
      'eslint-comments/require-description',
    ]
  );
});

test('unsafe HTML fails review and a timer warning stays advisory', async () => {
  const results = await scanExample(`
    export function sample(input: string) {
      setTimeout(() => {}, 10);
      return document.createRange().createContextualFragment(input);
    }
  `);
  assert.deepEqual(
    results.filter(isBlocking).map((r) => r.ruleId),
    ['no-unsanitized/method']
  );
  assert(
    results.some((r) => r.ruleId === 'obsidianmd/prefer-window-timers' && !isBlocking(r))
  );
});

test('parse failures and wrapped Function constructor errors cannot be accepted as warnings', () => {
  assert(isBlocking({ fatal: true }));
  assert(
    isBlocking({ ruleId: 'obsidianmd/rule-custom-message', message: '[no-new-func] ...' })
  );
});

test('warning increases fail independently of line numbers and unrelated fixes', () => {
  const warning = { file: 'src/a.ts', ruleId: 'rule' };
  const previous = countWarnings([warning, { ...warning, ruleId: 'another-rule' }]);
  assert.deepEqual(compareWarnings(previous, countWarnings([{ ...warning, line: 99 }])), []);
  assert.equal(compareWarnings(previous, countWarnings([warning, warning])).length, 1);
  assert.equal(
    compareWarnings(previous, countWarnings([{ ...warning, file: 'src/b.ts' }])).length,
    1
  );
});

test('preview flags API calls above the manifest minimum and recommends replacing deprecated APIs', async () => {
  const findings = await scanExample(`
    import { App, ButtonComponent } from 'obsidian';
    export function example(app: App, button: ButtonComponent, names: string[]) {
      app.loadLocalStorage('key');
      button.setDestructive();
      return names.contains('kindle');
    }
  `);
  const unsupported = findings.filter((r) => r.ruleId === 'obsidianmd/no-unsupported-api');
  assert.equal(unsupported.length, 1);
  const [api] = unsupported;
  assert.match(api.message, /ButtonComponent\.setDestructive/);
  assert(api && !isBlocking(api));
  assert.equal(levelOf(api), 'warning');
  const deprecated = findings.find((r) => r.ruleId === '@typescript-eslint/no-deprecated');
  assert(deprecated && !isBlocking(deprecated));
  assert.equal(levelOf(deprecated), 'recommendation');
});

test('Obsidian CSS warnings include nested selectors and exclude comments', async () => {
  const findings = await checkStyles(`/* :has(a) !important */
    @media (min-width: 100px) {
      a:has(svg) {
        display: block !important;
      }
    }`);
  assert.deepEqual(findings.map((r) => r.line).sort(), [3, 4]);
  assert(!findings.some(isBlocking));
  const unsafe = await checkStyles('a { background: url("https://example.com/a.png"); }');
  assert(unsafe.some(isBlocking));
});

test('README must use the manifest name', () => {
  assert.deepEqual(checkTitle('# Kindle Highlights\n', 'Kindle Highlights'), []);
  assert.equal(checkTitle('# Obsidian Kindle Plugin', 'Kindle Highlights').length, 1);
});

test('only unpinned production dependencies receive a recommendation', () => {
  const source = JSON.stringify(
    {
      dependencies: { a: '1.0.0-rc.6', b: '^2.0.0' },
      devDependencies: { c: '~1.2.3' },
    },
    null,
    2
  );
  const findings = checkRanges(source);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].line, 4);
  assert.equal(levelOf(findings[0]), 'recommendation');
});

test('advisory queries include distinct installed versions of transitive dependencies', () => {
  const versions = installedVersions({
    dependencies: {
      a: { version: '1', dependencies: { b: { version: '1' } } },
      b: { version: '2' },
      c: { version: '2', dependencies: { b: { version: '1' } } },
      optional: {},
    },
  });
  assert.deepEqual({ ...versions }, { a: ['1'], b: ['1', '2'], c: ['2'] });
});

test('direct filesystem access points to imports and skips ordinary strings', async () => {
  const results = await scanExample(`
    import fs from 'fs';
    const promises = require('node:fs/promises');
    const label = 'fs';
  `);
  const warnings = results.filter((r) => r.ruleId === 'no-restricted-syntax');
  assert.deepEqual(
    warnings.map((r) => r.line),
    [2, 3]
  );
  assert(!warnings.some(isBlocking));
});

test('multiple advisories for one dependency are visible individually', () => {
  const findings = advisoryFindings({ lib: [{ title: 'first' }, { title: 'second' }] });
  assert.equal(findings.length, 2);
  assert.match(findings[1].message, /lib.*second/);
});
