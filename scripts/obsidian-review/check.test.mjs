import assert from 'node:assert/strict';
import test from 'node:test';
import { isBlocking, scanExample } from './scanner.mjs';
import { compareWarnings, countWarnings } from './warnings.mjs';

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
