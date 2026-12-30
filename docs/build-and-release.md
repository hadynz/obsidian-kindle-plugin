# Build, Release & Operations — obsidian-kindle-plugin

## Build & Test

| Command                | Purpose         | Expected                                                 |
| ---------------------- | --------------- | -------------------------------------------------------- |
| `npm install`          | Install deps    | Clean (some deprecation warnings OK)                     |
| `npm run lint`         | ESLint          | 0 errors required. Warnings acceptable (32 as of v2.0.0) |
| `npm run test`         | Jest tests      | All pass (112 tests, 12 suites as of v2.0.0)             |
| `npm run test-verbose` | Jest verbose    | Same as above with detail                                |
| `npm run build`        | webpack → dist/ | Produces `dist/main.js` (~1MB) and `dist/manifest.json`  |

- **Pre-commit hooks**: lint-staged runs on staged files. Will reject commits with lint errors. Never bypass with `--no-verify`.
- **Node version**: 20.x in CI; 24.x also works locally. Older Node versions (15, 19) break with modern deps.

## Release Process

**Merging a new version to master releases it to users.** Nothing else does.

1. On a branch, run `node scripts/release.mjs bump <version>`. It sets the version in `package.json`, `manifest.json` and `versions.json`, and starts a section in `CHANGELOG.md`.
2. Write that section for users: what they will notice, with thanks to contributors. It becomes the release notes.
3. Open a PR. CI fails if the version files disagree or the notes are missing.
4. Try the build in Obsidian, then merge.
5. The release workflow (`.github/workflows/releases.yml`) lints, tests and builds. It then creates the tag and publishes the release with `main.js`, `manifest.json`, `styles.css` and the zip.
6. Obsidian offers the new version to users.

If the workflow fails, nothing is published. Obsidian reads the version from master, so fix it soon: for a temporary problem, re-run the failed job; otherwise merge a fix, and the workflow tries again.

Don't create releases by hand: the workflow skips a version that already has one, so its files would be missing.

`manifest.json` also contains `minAppVersion` (currently `0.10.2` — should be updated in a future session).

## Local Testing in Obsidian

Copy built artifacts into a vault's plugin directory:

```bash
VAULT="/Users/hosman/Documents/Test Vault/Test Vault"
PLUGIN_DIR="$VAULT/.obsidian/plugins/obsidian-kindle-plugin"
mkdir -p "$PLUGIN_DIR"
cp dist/main.js dist/manifest.json "$PLUGIN_DIR/"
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

- **CI** (`.github/workflows/main.yml`): Runs on PRs to master. Lint + test only.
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
