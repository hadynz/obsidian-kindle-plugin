# AGENTS.md — obsidian-kindle-plugin

Working conventions and decisions for AI-assisted development on this repo.

---

## Project Overview

- **What**: Obsidian plugin for syncing Kindle highlights/notes into an Obsidian vault
- **Tech**: TypeScript, Svelte, webpack, Obsidian Plugin API
- **Stars**: 1,200+ | **Forks**: 86 | **Status**: Revived (Feb 2026 after ~3 year hiatus)
- **Owner**: hadynz (GitHub SSH) — note: `gh` CLI may be authenticated as a different account

## Quick Reference

| Command         | Expected               |
| --------------- | ---------------------- |
| `npm run lint`  | 0 errors (warnings OK) |
| `npm run test`  | All pass (145+ tests)  |
| `npm run build` | `dist/main.js` (~1MB)  |
| Node version    | 20.x (CI) or 24.x      |

## Set Up and Check a Fresh Copy

No tools are needed beyond git and Node. There is no lockfile, on purpose (`.npmrc`), so use `npm install`, not `npm ci`.

```bash
npm install     # about 2 minutes; also installs the pre-commit hook
npm run lint    # tsc, svelte-check, eslint
npm run test    # jest; specs sit beside the code as src/**/*.spec.ts
npm run build   # webpack; CI does not run this on PRs, so run it yourself
```

Run all three checks before opening a PR. If `tsc` reports errors inside `node_modules`, suspect a newly released dependency, not your change.

**What cannot be tested in a container or CI:** Amazon login and a live Amazon sync. Cover the logic with unit tests, and list in the PR what the owner should check by hand. Never claim to have tested these.

## Try It in the Real Obsidian

Automated sessions have Obsidian and a virtual screen, installed by `.factory/setup.sh`. For any change a user can see, take screenshots of the built plugin and look at them:

```bash
npm run build
node scripts/obsidian/run.mjs                      # default tour; saves to obsidian-screenshots/
node scripts/obsidian/run.mjs out /tmp/steps.mjs   # your own steps; start from tour.mjs
```

It covers the settings, the sync window, a My Clippings import and the resulting notes, in a new vault each time. Attach the screenshots that show the change, before and after where that helps, and don't commit them. If `obsidian` or `Xvfb` is missing, say so instead of claiming to have checked the UI.

## Documentation

| Document                                           | Contents                                                                                                      |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| [Architecture](docs/architecture.md)               | Key files, sync behavior, properties format, Amazon regions                                                   |
| [Build & Release](docs/build-and-release.md)       | Build commands, versioning (3-file bump), release process, local testing, CI/CD, git conventions, GitHub auth |
| [Decisions](docs/decisions.md)                     | Deferred work, excluded PRs, open design questions                                                            |
| [Engineering Journal](docs/engineering-journal.md) | Session-by-session learnings, gotchas, and metrics                                                            |

## Critical Conventions

- **Version bumps** touch 3 files: `package.json`, `manifest.json`, `versions.json`
- **Merges** use `--no-ff` (preserves PR history). Exception: Foreman, the owner's automation, squash-merges its own PRs
- **Batch work** (3+ PRs) uses an integration branch, not direct-to-master
- **Pre-commit hooks** run lint-staged. Never bypass with `--no-verify`
- **`gh` CLI auth** may differ from SSH auth. Verify with `gh auth status` at session start
- **Manual validation** required for all new user-facing features. Owner tests locally in Obsidian vault before release.
