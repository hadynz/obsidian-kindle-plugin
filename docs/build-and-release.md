# Build, Release & Operations — obsidian-kindle-plugin

## Build & Test

Run `npm ci` from the repository root using Node 24. The private npm workspace at `scripts/obsidian-review` keeps the directory's checker and its TypeScript and ESLint versions separate from the plugin build.

| Command                  | What it checks                                                                                                                                  |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run verify`         | Release metadata, lint, review regression tests, directory checks, Jest, webpack and the release files. Both GitHub workflows use this command. |
| `npm run check:obsidian` | Directory checks for source, styles, package, dependencies, license, manifest and README.                                                       |
| `npm run lint`           | TypeScript, Svelte, project ESLint and directory checks.                                                                                        |
| `npm test`               | Directory checks followed by Jest. Use `npm run test-verbose` for detail.                                                                       |
| `npm run build`          | Directory checks followed by webpack and checks of the files in `dist/`.                                                                        |

## Test coverage

The project lint command checks all TypeScript, then runs strict null checks on production TypeScript with `tsc -p tsconfig.production.json`. Test fixtures and Svelte templates still use the existing project settings.

`npm run test:coverage` runs the directory check and Jest with coverage. Open `coverage/index.html` for the file breakdown. Both workflows run this through `npm run verify` and include the totals in the GitHub Actions job summary. An empty report fails verification. Jest also enforces 90% line and 85% branch coverage in each of the sync and file manager directories, and 95% line and 90% branch coverage in rendering. Desktop scenarios cover the actual host, settings layout and editor behavior separately.

Coverage includes production TypeScript under `src/`, even files the tests never import. It excludes declarations, tests, Svelte templates and the separate desktop scenarios. Use the Obsidian checks below for host behaviour.

## Community directory review

The checker prints errors, warnings and recommendations with file locations. GitHub Actions also shows counts by rule in the job summary. Errors always fail the check, including parser failures and restricted ESLint disables.

The source checks use [Obsidian's scanner configuration](https://github.com/obsidianmd/eslint-plugin/blob/0.4.2/docs/configuration.md#community-plugin-scanner-configuration) with severities calibrated against the 3.0.1 report and the 3.1.1 preview. We pin 0.4.2 for the source rules because 0.6.0 misses many of the preview's minimum API version findings. We keep 0.6.0 for manifest and license validation. CSS checks use [Obsidian's Stylelint rules](https://github.com/obsidianmd/stylelint-config). Compare against a fresh dashboard preview when updating these pins. The published scorecard groups direct filesystem access by bundle. Locally we flag each import in the source. The local rules also flagged `moment` and a named CSS color that the preview omitted.

The [npm advisory check](https://docs.npmjs.com/cli/v11/commands/npm-audit/#bulk-advisory-endpoint) sends installed production package names and versions to the public npm registry. It excludes development and peer dependencies. Advisories appear in the report without blocking releases because the registry changes independently of the code. If npm is offline or the lookup fails, the report marks the check unavailable. Run `npm --offline run check:obsidian` to skip the lookup explicitly.

`scripts/obsidian-review/warnings.json` records local warning and recommendation counts by file and rule. An increase fails locally and in CI, even when another count falls. Line moves are allowed. Replacing one warning with another under the same rule in the same file can leave the count unchanged. After fixing warnings, run `node scripts/obsidian-review/check.mjs --write-baseline` and review the diff for reductions. Never use a baseline update to hide a regression.

Before releasing, open [Kindle Highlights in the developer dashboard](https://community.obsidian.md/account/plugins/obsidian-kindle-plugin), select **Review branch** and run a preview scan on the exact PR commit. Check the **Error** findings first. After publishing, use **Check for new releases** if the listing still shows the previous version. Use **Request review** to recheck a detected release. Confirm search and installation work again. [Obsidian's review instructions](https://docs.obsidian.md/community-directory/manage-entry) cover each step.

Keep the pre-commit hooks enabled. They check staged TypeScript with ESLint and staged JS, CSS and Markdown with Prettier. Run `npx eslint --fix <file>` or `npx prettier --write <file>` and stage the result when needed.

## Release Process

**Merging a new version to master releases it to users.** Nothing else does.

For a minimum Obsidian version change, update `manifest.json` and describe it under `## Unreleased` in `CHANGELOG.md`. Keep the published entries in `versions.json` intact. The release workflow rejects pending notes until the version bump records the new minimum.

1. On a branch, run `node scripts/release.mjs bump <version>`. It sets the version in `package.json`, `package-lock.json`, `manifest.json` and `versions.json`, and promotes the unreleased notes or starts a new section in `CHANGELOG.md`.
2. Write that section for users: what they will notice, with thanks to contributors. It becomes the release notes.
3. Open a PR. CI fails if the version files disagree or the notes are missing.
4. Try the build in Obsidian, then merge.
5. The release workflow (`.github/workflows/releases.yml`) lints, tests and builds. It attests `main.js`, `manifest.json` and `styles.css` using GitHub Actions, then publishes those three files. A failed attestation stops publication.
6. Obsidian scans the published release. Check the directory review as described above.

If the workflow fails, nothing is published. Obsidian reads the version from master, so fix it soon: for a temporary problem, re-run the failed job; otherwise merge a fix, and the workflow tries again.

Don't create releases by hand: the workflow skips a version that already has one, so its files would be missing.

`minAppVersion` in `manifest.json` sets the oldest supported Obsidian version. When raising it, add an `## Unreleased` section to `CHANGELOG.md` and leave published entries in `versions.json` intact. The bump command records the new minimum for the next release.

## Local Testing in Obsidian

Copy built artifacts into a vault's plugin directory:

```bash
VAULT="/Users/hosman/Documents/Test Vault/Test Vault"
PLUGIN_DIR="$VAULT/.obsidian/plugins/obsidian-kindle-plugin"
mkdir -p "$PLUGIN_DIR"
cp dist/main.js dist/manifest.json dist/styles.css "$PLUGIN_DIR/"
```

Then restart Obsidian (or toggle the plugin off/on in Settings → Community Plugins).

To test release artifacts specifically:

```bash
gh release download <version> --pattern 'main.js' --pattern 'manifest.json' --dir /tmp/kindle-release --clobber
cp /tmp/kindle-release/* "$PLUGIN_DIR/"
```

## Git Conventions

- **Merge strategy**: `--no-ff` for all PR merges (preserves history)
- **Integration branches**: For large batch work (3+ PRs), use an integration branch (e.g., `revival/v2.0.0`) and merge to master only after full verification
- **Branch protection**: Rules exist on master (require PR) but owner can bypass
- **Commit messages**: Conventional-ish. Prefixes: `fix:`, `feat:`, `chore:`, `ci:`

## CI/CD

- **CI** (`.github/workflows/main.yml`): Runs on PRs to master. Runs `npm run verify`.
- **Release** (`.github/workflows/releases.yml`): Runs on pushes to master. Publishes a release if the version has none.
- Both use Node 24, `actions/checkout@v4`, `actions/setup-node@v4`

## GitHub Auth

The repo owner's SSH key authenticates as `hadynz`. The `gh` CLI may be authenticated as a different account (`hosman-nz`).

- **Git operations** (push, pull, fetch) use SSH → works as `hadynz`
- **GitHub API** (`gh` CLI) uses OAuth token → may be `hosman-nz`

If `gh` API calls return 404/403:

1. `gh auth status` — check active account
2. `gh auth switch` — switch to `hadynz`

**Always verify at session start** which account `gh` is using, especially before releases or PR operations.
