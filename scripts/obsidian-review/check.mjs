import fs from 'node:fs';
import { isBlocking, scan } from './scanner.mjs';
import { checkAdvisories, checkRanges, checkStyles, checkTitle } from './extras.mjs';
import { compareWarnings, countWarnings, levelOf } from './warnings.mjs';

const budgetFile = new URL('./warnings.json', import.meta.url);
const read = (file) => fs.readFileSync(file, 'utf8');
const findings = [
  ...(await scan()),
  ...(await checkStyles(read('styles.css'))),
  ...checkRanges(read('package.json')),
  ...checkTitle(read('README.md'), JSON.parse(read('manifest.json')).name),
];

// Registry advisories change independently of the code. Always show them,
// but keep network failures and newly published advisories out of the gate.
const counts = countWarnings(findings.filter((finding) => !isBlocking(finding)));
let skipped = '';
try {
  if (process.env.npm_config_offline === 'true') throw Error('npm offline mode');
  findings.push(...(await checkAdvisories()));
} catch (error) {
  skipped = 'Dependency advisory check unavailable.';
  console.warn(skipped, error.message);
}

const totals = { error: 0, warning: 0, recommendation: 0 };
for (const result of findings) {
  const { file, line, column, ruleId, message } = result;
  const level = isBlocking(result) ? 'error' : levelOf(result);
  totals[level]++;
  console.log(`${file}:${line}:${column} ${level} ${ruleId ?? 'parse'} ${message}`);
}
const summary = `Obsidian review: ${totals.error} errors, ${totals.warning} warnings, ${totals.recommendation} recommendations`;
console.log(summary);

if (process.env.GITHUB_STEP_SUMMARY) {
  const rows = Object.entries(countWarnings(findings, ({ ruleId }) => ruleId ?? 'parse')).map(
    ([key, count]) => `| ${key} | ${count} |`
  );
  fs.appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    [`## ${summary}`, skipped, '', '| Rule | Count |', '| --- | ---: |', ...rows, ''].join(
      '\n'
    )
  );
}

if (process.argv.includes('--write-baseline')) {
  if (totals.error)
    throw Error('Fix all Obsidian errors before updating the warning baseline.');
  fs.writeFileSync(budgetFile, JSON.stringify(counts, null, 2) + '\n');
} else {
  const changes = compareWarnings(JSON.parse(read(budgetFile)), counts);
  for (const change of changes) console.error('New Obsidian finding:', change);
  if (changes.length || totals.error) process.exitCode = 1;
}
