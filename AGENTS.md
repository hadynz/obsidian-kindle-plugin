# AGENTS.md — obsidian-kindle-plugin

Working conventions and decisions for AI-assisted development on this repo.

---

## Project Overview

- **What**: Obsidian plugin for syncing Kindle highlights/notes into an Obsidian vault
- **Tech**: TypeScript, Svelte, webpack, Obsidian Plugin API
- **Stars**: 1,200+ | **Forks**: 86 | **Status**: Revived (Feb 2026 after ~3 year hiatus)
- **Owner**: hadynz (GitHub SSH) — note: `gh` CLI may be authenticated as a different account

## Guiding principles

Use built-in Obsidian features, standard Markdown and documented public APIs. If Obsidian has no supported way to provide a behaviour, explain the limitation and leave it out. Do not recreate it with CSS selectors targeting Obsidian’s interface, DOM manipulation or private APIs. Keep plugin styles scoped to the plugin’s own interface.

Leave property visibility to Obsidian. Never hide frontmatter on the reader’s behalf, change their display settings or provide CSS workarounds. See [Native Obsidian behaviour](docs/decisions.md#native-obsidian-behaviour).

## Quick Reference

| Command         | Expected               |
| --------------- | ---------------------- |
| `npm run lint`  | 0 errors (warnings OK) |
| `npm run test`  | All pass (145+ tests)  |
| `npm run build` | `dist/main.js` (~1MB)  |
| Node version    | 24.x (CI and local)    |

## Set Up and Check a Fresh Copy

No tools are needed beyond git and Node. Use `npm ci` for a reproducible install. Commit `package-lock.json` alongside dependency changes.

```bash
npm ci          # installs locked dependencies and the pre-commit hook
npm run lint    # tsc, svelte-check, eslint, directory review
npm run test    # jest; specs sit beside the code as src/**/*.spec.ts
npm run build   # directory checks, webpack and release files
npm run verify  # complete PR and release checks, including the commands above
```

Run `npm run verify` before opening a PR. For review warnings and the dashboard preview, see [Community directory review](docs/build-and-release.md#community-directory-review). If `tsc` reports errors inside `node_modules`, suspect a newly released dependency, not your change.

**What CI does not test:** the Obsidian UI, Amazon login and a live Amazon sync. Check these as below, or list in the PR what the owner should check by hand. Never claim to have tested something you didn't run.

## Try It in the Real Obsidian

Automated sessions have Obsidian and a virtual screen, installed by `.factory/setup.sh`. For any change a user can see, take screenshots of the built plugin and look at them:

```bash
npm run build
node scripts/obsidian/run.mjs                      # default tour; saves to obsidian-screenshots/
node scripts/obsidian/run.mjs out /tmp/steps.mjs   # your own steps; start from tour.mjs
```

It covers the settings, the sync window, a My Clippings import and the resulting notes, in a new vault each time. Attach the screenshots that show the change, before and after where that helps, and don't commit them. If `obsidian` or `Xvfb` is missing, say so instead of claiming to have checked the UI.

### Amazon login and live sync

For a change to the login, the scraper or the Amazon sync, sign in to the real Amazon and sync:

```bash
node scripts/obsidian/run.mjs out scripts/obsidian/amazon-login.mjs
```

- It reads a throwaway test account from `KINDLE_TEST_EMAIL` and `KINDLE_TEST_PASSWORD`. Without them it checks the email step only, so say which of the two you ran.
- Never put those values in code, commits, comments, PR text or screenshots.
- Each run is a new sign-in. Run it once before and once after a change, not in a loop, or Amazon may lock the account.
- If it stops on a page it doesn't know, look at the screenshot it saved. Extend the script for an ordinary page. If Amazon asks for a code or a CAPTCHA, stop and tell the owner.

## Documentation

| Document                                           | Contents                                                                                           |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| [Architecture](docs/architecture.md)               | Key files, sync behavior, properties format, Amazon regions                                        |
| [Build & Release](docs/build-and-release.md)       | Build commands, release process, version bumps, local testing, CI/CD, git conventions, GitHub auth |
| [Decisions](docs/decisions.md)                     | Deferred work, excluded PRs, open design questions                                                 |
| [Engineering Journal](docs/engineering-journal.md) | Session-by-session learnings, gotchas, and metrics                                                 |

## Critical Conventions

- **Merging a new version releases it to users.** Change the version only when asked for a release, with `node scripts/release.mjs bump <version>`, and write its notes in `CHANGELOG.md`
- **Merges** use `--no-ff` (preserves PR history). Exception: Foreman, the owner's automation, squash-merges its own PRs
- **Batch work** (3+ PRs) uses an integration branch, not direct-to-master
- **Pre-commit hooks** check staged TypeScript with ESLint and staged JS, CSS and Markdown with Prettier. Never bypass with `--no-verify`
- **`gh` CLI auth** may differ from SSH auth. Verify with `gh auth status` at session start
- **Manual validation** required for all new user-facing features. Owner tests locally in Obsidian vault before release.
