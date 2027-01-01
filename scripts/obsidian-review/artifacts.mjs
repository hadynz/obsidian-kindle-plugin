import assert from 'node:assert/strict';
import fs from 'node:fs';

for (const name of ['main.js', 'manifest.json', 'styles.css']) {
  const file = 'dist/' + name;
  assert(fs.statSync(file).isFile() && fs.statSync(file).size > 0, `Missing or empty ${file}`);
}
for (const name of ['manifest.json', 'styles.css']) {
  assert(
    fs.readFileSync('dist/' + name).equals(fs.readFileSync(name)),
    `Outdated dist/${name}`
  );
}
assert.deepEqual(
  fs.readdirSync('dist').filter((file) => file.endsWith('.js')),
  ['main.js'],
  'Obsidian only installs one JavaScript file. Bundle all chunks into main.js.'
);

// Check shipped code too. A dependency can introduce these calls without
// triggering a source lint rule. Nunjucks currently needs two constructors.
const bundle = fs.readFileSync('dist/main.js', 'utf8');
assert.doesNotMatch(bundle, /\beval\s*\(/, 'Unexpected eval in the plugin bundle');
assert(
  (bundle.match(/\bFunction\s*\(/g) ?? []).length <= 2,
  'Unexpected Function constructor in the plugin bundle'
);
assert.doesNotMatch(
  bundle,
  /\brequire\s*\(\s*['"](?:node:)?fs(?:\/promises)?['"]\s*\)/,
  'Unexpected direct filesystem access in the plugin bundle'
);
console.log('Obsidian release files verified.');
