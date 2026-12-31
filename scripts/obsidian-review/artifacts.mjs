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
console.log('Obsidian release files verified.');
