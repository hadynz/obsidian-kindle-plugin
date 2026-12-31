import fs from 'node:fs';
import { isBlocking, scan } from './scanner.mjs';
import { compareWarnings, countWarnings } from './warnings.mjs';

const budgetFile = new URL('./warnings.json', import.meta.url);
const findings = await scan();
const title = fs
  .readFileSync('README.md', 'utf8')
  .match(/^#\s+(.+)$/m)?.[1]
  .trim();
if (title !== JSON.parse(fs.readFileSync('manifest.json', 'utf8')).name) {
  findings.push({
    file: 'README.md',
    line: 1,
    column: 1,
    ruleId: 'directory/readme-title',
    message: 'README title does not match the manifest name.',
  });
}

const errors = findings.filter(isBlocking);
const counts = countWarnings(findings.filter((finding) => !isBlocking(finding)));
for (const result of findings) {
  const { file, line, column, ruleId, message } = result;
  const level = isBlocking(result) ? 'error' : 'warning';
  console.log(`${file}:${line}:${column} ${level} ${ruleId ?? 'parse'} ${message}`);
}
console.log(
  `Obsidian review: ${errors.length} errors, ${findings.length - errors.length} warnings`
);

if (process.argv.includes('--write-baseline')) {
  if (errors.length)
    throw Error('Fix all Obsidian errors before updating the warning baseline.');
  fs.writeFileSync(budgetFile, JSON.stringify(counts, null, 2) + '\n');
} else {
  const changes = compareWarnings(JSON.parse(fs.readFileSync(budgetFile, 'utf8')), counts);
  for (const change of changes) console.error('New Obsidian warning:', change);
  if (changes.length || errors.length) process.exitCode = 1;
}
