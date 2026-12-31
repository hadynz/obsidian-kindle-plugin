// The version files and release notes. The release itself is .github/workflows/releases.yml.
//
//   node scripts/release.mjs bump 2.3.3   set the version everywhere, and start its notes
//   node scripts/release.mjs check        fail if the version files disagree or notes are missing
//   node scripts/release.mjs notes        print the current version's notes
import fs from 'node:fs';

const CHANGELOG = 'CHANGELOG.md';
const PLACEHOLDER = '- TODO: what users will notice';
const VERSION = /^\d+\.\d+\.\d+$/; // Obsidian takes no "v" and no suffix

const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, json) => fs.writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`);

function fail(message) {
  console.error(message);
  process.exit(1);
}

/** The text under "## <version>", up to the next version. */
function notes(version) {
  const sections = fs.readFileSync(CHANGELOG, 'utf8').split(/^## /m).slice(1);
  const section = sections.find((s) => s.split('\n')[0].trim() === version);
  return section?.split('\n').slice(1).join('\n').trim();
}

function check(publishing = false) {
  const { version, minAppVersion } = read('manifest.json');
  if (!VERSION.test(version)) fail(`manifest.json: "${version}" is not a version like 2.3.3`);
  const packaged = read('package.json').version;
  if (packaged !== version)
    fail(`package.json says ${packaged}, manifest.json says ${version}`);
  const lock = read('package-lock.json');
  if (lock.version !== version || lock.packages[''].version !== version)
    fail(`package-lock.json must match manifest.json version ${version}`);
  // During development the manifest can target a newer app than the last
  // published build. Never overwrite that build's compatibility record.
  const unreleased = notes('Unreleased') !== undefined;
  if (publishing && unreleased)
    fail('Bump the plugin version before publishing unreleased changes.');
  const recorded = read('versions.json')[version];
  if (
    !VERSION.test(minAppVersion) ||
    !VERSION.test(recorded) ||
    (!unreleased && recorded !== minAppVersion)
  ) {
    fail(`versions.json needs "${version}": "${minAppVersion}"`);
  }
  const text = notes(version);
  if (!text) fail(`${CHANGELOG} has no notes under "## ${version}"`);
  if (text.includes(PLACEHOLDER)) fail(`${CHANGELOG}: write the notes for ${version}`);
  return { version, text, unreleased };
}

function bump(version) {
  if (!VERSION.test(version ?? '')) fail('Give a version like 2.3.3');
  const manifest = read('manifest.json');
  const [now, next] = [manifest.version, version].map((v) => v.split('.').map(Number));
  const at = next.findIndex((n, i) => n !== now[i]);
  if (at === -1 || next[at] < now[at])
    fail(`${version} is not newer than ${manifest.version}`);

  const lock = read('package-lock.json');
  lock.version = version;
  lock.packages[''].version = version;
  write('package-lock.json', lock);
  write('manifest.json', { ...manifest, version });
  write('package.json', { ...read('package.json'), version });
  write('versions.json', { ...read('versions.json'), [version]: manifest.minAppVersion });
  if (notes('Unreleased') !== undefined) {
    const text = fs.readFileSync(CHANGELOG, 'utf8');
    fs.writeFileSync(CHANGELOG, text.replace(/^## Unreleased[ \t]*$/m, `## ${version}`));
  } else if (notes(version) === undefined) {
    const text = fs.readFileSync(CHANGELOG, 'utf8');
    const first = text.search(/^## /m);
    const section = `## ${version}\n\n${PLACEHOLDER}\n\n`;
    fs.writeFileSync(CHANGELOG, text.slice(0, first) + section + text.slice(first));
  }
  console.log(`Set ${version}. Now write its notes in ${CHANGELOG}.`);
}

const [command, argument] = process.argv.slice(2);
if (command === 'bump') bump(argument);
else if (command === 'check') {
  const { version, unreleased } = check();
  console.log(
    unreleased ? `Development build after ${version}` : `${version} is ready to release`
  );
} else if (command === 'notes') console.log(check(true).text);
else fail('Use: node scripts/release.mjs bump <version> | check | notes');
