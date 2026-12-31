// Check the staged blobs, including partially staged files, without changing
// the working tree or pulling unrelated edits into the commit.
import { execFileSync } from 'node:child_process';
import { ESLint } from 'eslint';
import prettier from 'prettier';

const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
const paths = git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z')
  .split('\0')
  .filter((path) => /\.(ts|js|md|css)$/.test(path));
const eslint = new ESLint();
const formatter = await eslint.loadFormatter('stylish');
for (const filePath of paths) {
  const source = git('show', ':' + filePath);
  if (filePath.endsWith('.ts')) {
    const results = await eslint.lintText(source, { filePath });
    if (results.some((result) => result.errorCount)) {
      console.error(formatter.format(results));
      process.exitCode = 1;
    }
  } else {
    const options = await prettier.resolveConfig(filePath);
    if (!prettier.check(source, { ...options, filepath: filePath })) {
      console.error(`Format ${filePath} with prettier --write and stage it again.`);
      process.exitCode = 1;
    }
  }
}
