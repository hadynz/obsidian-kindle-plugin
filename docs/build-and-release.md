# Build, Release & Operations — obsidian-kindle-plugin

## Build & Test

Run `npm install` from the repository root using Node 20.19+ or 24. The private npm workspace at `scripts/obsidian-review` keeps the directory's checker and its TypeScript and ESLint versions separate from the plugin build.

| Command                  | What it checks                                                                                                                                  |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run verify`         | Release metadata, lint, review regression tests, directory checks, Jest, webpack and the release files. Both GitHub workflows use this command. |
| `npm run check:obsidian` | Obsidian's lint rules for plugin source, package, license and manifest, plus the README title and warning counts.                               |
| `npm run lint`           | TypeScript, Svelte and project ESLint rules.                                                                                                    |
| `npm test`               | Directory checks followed by Jest. Use `npm run test-verbose` for detail.                                                                       |
| `npm run build`          | Directory checks followed by webpack and checks of the files in `dist/`.                                                                        |

## Community directory review

The checker uses Obsidian's [documented scanner configuration](https://github.com/obsidianmd/eslint-plugin/blob/0.6.0/docs/configuration.md#community-plugin-scanner-configuration) and the severity of the disable-comment rules in the 3.0.1 review. All blocking errors fail the check, including parser failures. The checker also reports advisory findings. The directory can use a different rule version or severity, and its scans of dependencies, runtime behaviour and published assets run separately.

`scripts/obsidian-review/warnings.json` records warning counts by file and rule. An increase fails locally and in CI, even when another count falls. Line moves are allowed. Replacing one warning with another under the same rule in the same file can leave the count unchanged. After fixing warnings, run `node scripts/obsidian-review/check.mjs --write-baseline` and review the diff for reductions. Never use a baseline update to hide a regression.

Before releasing, open [Kindle Highlights in the developer dashboard](https://community.obsidian.md/account/plugins/obsidian-kindle-plugin), select **Review branch** and run a preview scan on the exact PR commit. Check the **Error** findings first. After publishing, use **Check for new releases** if the listing still shows the previous version. Use **Request review** to recheck a detected release. Confirm search and installation work again. [Obsidian's review instructions](https://docs.obsidian.md/community-directory/manage-entry) cover each step.

Keep the pre-commit hooks enabled. They run lint-staged on the files being committed.

## Release Process

**Merging a new version to master releases it to users.** Nothing else does.

1. On a branch, run `node scripts/release.mjs bump <version>`. It sets the version in `package.json`, `manifest.json` and `versions.json`, and starts a section in `CHANGELOG.md`.
2. Write that section for users: what they will notice, with thanks to contributors. It becomes the release notes.
3. Open a PR. CI fails if the version files disagree or the notes are missing.
4. Try the build in Obsidian, then merge.
5. The release workflow (`.github/workflows/releases.yml`) lints, tests and builds. It then creates the tag and publishes the release with `main.js`, `manifest.json`, `styles.css` and the zip.
6. Obsidian scans the published release. Check the directory review as described above.

If the workflow fails, nothing is published. Obsidian reads the version from master, so fix it soon: for a temporary problem, re-run the failed job; otherwise merge a fix, and the workflow tries again.

Don't create releases by hand: the workflow skips a version that already has one, so its files would be missing.

`manifest.json` also contains `minAppVersion` (currently `0.10.2` — should be updated in a future session).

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
- Both use Node 20, `actions/checkout@v4`, `actions/setup-node@v4`

## GitHub Auth

The repo owner's SSH key authenticates as `hadynz`. The `gh` CLI may be authenticated as a different account (`hosman-nz`).

- **Git operations** (push, pull, fetch) use SSH → works as `hadynz`
- **GitHub API** (`gh` CLI) uses OAuth token → may be `hosman-nz`

If `gh` API calls return 404/403:

1. `gh auth status` — check active account
2. `gh auth switch` — switch to `hadynz`

**Always verify at session start** which account `gh` is using, especially before releases or PR operations.
