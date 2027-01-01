import fs from 'node:fs';

const { total } = JSON.parse(fs.readFileSync('coverage/coverage-summary.json', 'utf8'));
if (!total?.lines?.total) throw new Error('Jest collected no production TypeScript lines.');

if (process.env.GITHUB_STEP_SUMMARY) {
  const rows = ['lines', 'branches', 'functions', 'statements'].map((metric) => {
    const counts = total[metric];
    return `| ${metric} | ${counts.covered} / ${counts.total} | ${counts.pct}% |`;
  });
  fs.appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    [
      '\n## Production TypeScript coverage',
      '',
      '| Metric | Covered | Coverage |',
      '| --- | ---: | ---: |',
      ...rows,
      '',
    ].join('\n')
  );
}
