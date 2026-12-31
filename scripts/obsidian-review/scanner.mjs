import path from 'node:path';
import { ESLint } from 'eslint';
import obsidian from 'eslint-plugin-obsidianmd';

// Mirror the scanner layer used for Kindle Highlights. Preserve Obsidian's
// options for each rule, including the list of forbidden disable comments.
// https://github.com/obsidianmd/eslint-plugin/blob/0.6.0/docs/configuration.md#community-plugin-scanner-configuration
const blockers = new Set([
  'no-eval',
  'no-implied-eval',
  '@typescript-eslint/no-implied-eval',
  'no-new-func',
  'no-unsanitized/method',
  'no-unsanitized/property',
  'obsidianmd/regex-lookbehind',
  'obsidianmd/no-forbidden-elements',
]);
const skip = new Set([
  'no-undef',
  'import/no-unresolved',
  '@typescript-eslint/restrict-template-expressions',
  '@typescript-eslint/no-base-to-string',
  'obsidianmd/commands/no-command-in-command-id',
  'obsidianmd/commands/no-plugin-id-in-command-id',
]);
const config = obsidian.configs.recommended.map((block) => {
  if (!block.rules) return block;
  const rules = { ...block.rules };
  for (const rule of Object.keys(rules)) {
    if (skip.has(rule) || rule.startsWith('@typescript-eslint/no-unsafe-'))
      rules[rule] = 'off';
  }
  return { ...block, rules };
});

const eslint = new ESLint({
  // Keep ESLint 9 away from the project's ESLint 7 pre-commit cache.
  cacheLocation: 'node_modules/.cache/obsidian-review',
  overrideConfigFile: true,
  overrideConfig: [
    ...config,
    {
      ignores: [
        '**/*.{test,tests,spec,specs,e2e}.*',
        '**/{test,tests,__tests__,mocks,__mocks__,testUtils,i18n,i18next,locale,locales,translations,l10n}/**',
      ],
    },
    {
      files: ['**/*.{ts,tsx}'],
      languageOptions: {
        parserOptions: {
          project: './tsconfig.json',
          tsconfigRootDir: process.cwd(),
          // In CI the single-run parser can read the on-disk file instead of a
          // lintText fixture. Use the same parser mode locally and on Actions.
          disallowAutomaticSingleRunInference: true,
        },
      },
    },
    { linterOptions: { reportUnusedDisableDirectives: 'off' } },
  ],
});
export async function scan() {
  const results = await eslint.lintFiles([
    'src/**/*.{ts,tsx,js,jsx}',
    'manifest.json',
    'package.json',
    'LICENSE',
  ]);
  return results.flatMap(({ filePath, messages }) =>
    messages.map((message) => ({
      file: path.relative(process.cwd(), filePath).split(path.sep).join('/'),
      ...message,
    }))
  );
}

export async function scanExample(source) {
  const [result] = await eslint.lintText(source, { filePath: 'src/index.ts' });
  return result.messages;
}

export function isBlocking({ ruleId, fatal, message }) {
  // The custom-message wrapper combines no-console with no-new-func.
  return Boolean(
    fatal ||
      !ruleId ||
      blockers.has(ruleId) ||
      ruleId.startsWith('eslint-comments/') ||
      message.startsWith('[no-new-func]')
  );
}
