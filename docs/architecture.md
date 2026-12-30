# Architecture — obsidian-kindle-plugin

## Key Files

| File                         | Purpose                                                            |
| ---------------------------- | ------------------------------------------------------------------ |
| `src/index.ts`               | Plugin entry point. Registers commands, settings tab, sync-on-boot |
| `src/scraper/scrapeBooks.ts` | Core scraping logic. Hits Amazon Kindle Reader                     |
| `src/scraper/session.ts`     | Amazon session management (login/logout)                           |
| `src/fileManager/index.ts`   | Reads/writes highlight files to vault. Handles properties format   |
| `src/amazonRegion.ts`        | Amazon region definitions (10 regions supported)                   |
| `src/models.ts`              | TypeScript interfaces (Book, BookHighlight, etc.)                  |

## Sync Behavior

- The sign-in window and the notebook client use the same persistent Electron session. Sign-in ends on a matching regional reader origin and protocol, closure, cancellation, a fatal load failure or five minutes without completion. A retry replaces any outstanding window. `src/scraper/notebook.ts` uses session.fetch, available in recent desktop installers. Each page has a 30-second deadline. Cancellation stops waiting and ignores late responses.
- The full notebook must have its validity marker. Later list fragments follow `library=list` with the already encoded token. Per-book fragments must omit that marker and contain both pagination fields. Empty values indicate the end of pagination. A missing field, repeated cursor, empty continuation, HTTP partial response or annotation outside its expected row stops sync. A library or book must finish within 1,000 pages. The limit counts requests.
- Amazon and My Clippings each index the selected folder once per run. Sync uses cached metadata where available and reads missing or inconsistent entries in batches of eight, with at most three read attempts per note. `BookIndex` matches Amazon books by ASIN and uses title plus legacy ID for notes without an ASIN. `diffBooks` selects new books, changed or unknown dates and recent activity. Single-note resync goes straight to that ASIN.
- Per-book vault errors remain on the completion screen. Partial Amazon runs do not advance the last successful sync date. Optional product metadata and logout still use a rendered window.
- Ambiguous matches and occupied filenames fail without changing those notes. Before an update, the plugin checks identity against the file on disk. It compares the contents again inside `Vault.process` to avoid losing concurrent edits. Older Obsidian versions fall back to a separate read and write, which leaves a race between the two operations.

### Offline sync check

Run `npm run build` and then `node scripts/obsidian/run.mjs obsidian-screenshots scripts/obsidian/notebook.mjs` on a machine with Obsidian and Xvfb. The test points only the disposable vault's plugin copy at a local notebook and turns off product metadata. It exercises cancellation and retry, both levels of pagination, expired authentication, unavailable metadata, duplicate notes and preservation of personal text and properties. Live Amazon behavior needs a separate check.

See the [roadmap](roadmap.md) for known gaps and validation before release.

## Properties Format (v2.0.0)

- Files use Obsidian's native properties/frontmatter format (introduced in PR #328)
- Migration is a **manual command**: `Kindle: Migrate properties to new format`
- Backward compatible — plugin reads both old and new format
- No automatic migration prompt on startup (potential future enhancement)

## Amazon Regions

10 regions supported as of v2.0.0:

`.com`, `.co.uk`, `.co.jp`, `.de`, `.fr`, `.es`, `.it`, `.in`, `.nl`, `.ca`

Regions are defined in `src/amazonRegion.ts`. Product page URLs and scraping endpoints are region-aware.
