import { execFileSync } from 'node:child_process';
import stylelint from 'stylelint';
import obsidianCSS from 'stylelint-config-obsidianmd';

export async function checkStyles(code) {
  // Use Obsidian's review rules without the inherited general formatting preset.
  const { plugins, rules } = obsidianCSS;
  const {
    results: [result],
  } = await stylelint.lint({ code, config: { plugins, rules } });
  return result.warnings.map(({ line, column, rule, text, severity }) => ({
    file: 'styles.css',
    line,
    column,
    ruleId: 'css/' + rule,
    message: text,
    fatal: severity === 'error',
  }));
}

export function checkTitle(readme, name) {
  if (readme.match(/^#[ \t]+(.+)$/m)?.[1].trim() === name) return [];
  return [
    {
      file: 'README.md',
      line: 1,
      column: 1,
      ruleId: 'directory/readme-title',
      message: 'README title does not match the manifest name.',
    },
  ];
}

export function checkRanges(source) {
  const { dependencies } = JSON.parse(source);
  const lines = source.split('\n');
  return Object.entries(dependencies).flatMap(([name, version]) => {
    if (/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(version)) return [];
    const line = lines.findIndex((text) => text.includes(JSON.stringify(name)));
    return [
      {
        file: 'package.json',
        line: line + 1,
        column: lines[line].indexOf('"') + 1,
        ruleId: 'directory/dependency-range',
        message: `Prefer an exact version for ${name} (currently ${version}).`,
      },
    ];
  });
}

// Use the installed production tree. The project deliberately has no lockfile.
export function installedVersions(tree) {
  const versions = Object.create(null);
  function visit({ dependencies }) {
    for (const [name, child] of Object.entries(dependencies ?? {})) {
      if (!child.version) continue;
      const values = (versions[name] ??= []);
      if (!values.includes(child.version)) values.push(child.version);
      visit(child);
    }
  }
  visit(tree);
  return versions;
}

// https://docs.npmjs.com/cli/v11/commands/npm-audit/#bulk-advisory-endpoint
export async function checkAdvisories() {
  const args = ['ls', '--json', '--all', '--omit=dev', '--omit=peer', '--workspaces=false'];
  const npm = process.env.npm_execpath;
  const tree = execFileSync(npm ? process.execPath : 'npm', npm ? [npm, ...args] : args);
  const response = await fetch(
    'https://registry.npmjs.org/-/npm/v1/security/advisories/bulk',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(installedVersions(JSON.parse(tree))),
      signal: AbortSignal.timeout(8000),
    }
  );
  if (!response.ok) throw Error(`npm registry returned ${response.status}`);
  return advisoryFindings(await response.json());
}

export function advisoryFindings(report) {
  return Object.entries(report).flatMap(([name, advisories]) =>
    advisories.map(({ title, url }) => ({
      file: 'package.json',
      line: 1,
      column: 1,
      ruleId: 'directory/dependency-advisory',
      message: `${name} — ${title} ${url}`,
    }))
  );
}
