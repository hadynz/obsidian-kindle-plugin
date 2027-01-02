# Architecture — obsidian-kindle-plugin

## Key Files

| File                         | Purpose                                                            |
| ---------------------------- | ------------------------------------------------------------------ |
| `src/index.ts`               | Plugin entry point. Registers commands, settings tab, sync-on-boot |
| `src/scraper/scrapeBooks.ts` | Core scraping logic. Hits Amazon Kindle Reader                     |
| `src/scraper/session.ts`     | Amazon session management (login/logout)                           |
| `src/fileManager/index.ts`   | Reads/writes highlight files to vault. Handles properties format   |
| `src/amazonRegion.ts`        | Amazon region definitions and notebook routing                     |
| `src/models.ts`              | TypeScript interfaces (Book, BookHighlight, etc.)                  |

## Shelf and destination

The sync window reads cached note counts for the selected destination. It shows up to five recently modified books with local illustrations when Kindle cover images are missing. Clicking the Re:read link opens its homepage with the fixed referral tag `utm_source=obsidian`. The link includes no vault or user data. Dismissal applies only to Shelf. The settings home always includes the re:read banner above the navigation rows. The About group links to the release notes, documentation and support options.

**Save to** and **Settings → Browse** use the same picker. Search matches full paths across the vault. **New folder** creates a child in the current folder and enters it. **Use this folder** saves the destination for future syncs and clears per-book checks and the previous sync time when the path changes. Cancelling leaves created folders in place. Existing notes stay where they are. New book notes go in the destination’s `Books/` folder. A vault-root import scans top-level notes and the immediate children of `Books/`. Named destinations include nested notes.

Run `node scripts/obsidian/run.mjs obsidian-screenshots scripts/obsidian/shelf.mjs` after building to check populated shelves, folder changes, dismissal and missing folders with a disposable vault.

## Settings navigation

The settings tab assembles Library, Sync, Book metadata, Notes and highlights, and Templates from `src/settings/pages/`. Draft validation lives in `src/settings/renderSample.ts` and works independently of the preview window. Obsidian 1.13 and later handle navigation and search. On earlier versions, `LegacyPages` in `src/settings/navigation.ts` renders the same definitions with a Back button. Each section contains rows only. The template editors share one page. `PreviewPanel` in `src/settings/panel.ts` follows the active page and renders either inline or in an Obsidian pop-out. Closing settings detaches the preview view. Drafts are validated even when the preview is closed. The preview uses sample data, the same renderers as sync and Obsidian's Markdown renderer. Each template has its own in-memory draft. Only saving activates a draft. Switching to the built-in format moves the saved code to `inactiveTemplates`, which is ignored by rendering and metadata checks.

`src/store/settingsStore.ts` selects the previous layouts for vaults with saved settings but no appearance preferences. Filename cleanup, book layout and highlight style can change independently. Existing custom highlight templates retain their whitespace rules until edited. `src/rendering/appearance.ts` builds the simple layouts and recognises balanced ASCII and full-width parentheses.

`src/editor/blockIds.ts` uses CodeMirror decorations in Live Preview. It checks the file and Obsidian's block metadata before hiding a Kindle ID and reveals it on the active line. No IDs are removed from Markdown.

Remembering a My Clippings file is opt-in. One-time imports use a file input. With remembering enabled, a read-only file handle is saved in IndexedDB after parsing. Only its random lookup key is kept in vault-local storage. Neither the handle nor the file contents go into synced plugin settings. Disabling the setting or choosing Forget file clears the selection. Earlier versions saved an absolute path, so the first import after upgrading requires a fresh selection. A missing file or inaccessible handle reopens the picker. Hosts without file handles use one-time imports.

After building, run `node scripts/obsidian/run.mjs obsidian-screenshots scripts/obsidian/studio.mjs` for the Settings window and repeat with `scripts/obsidian/block-ids.mjs` for the editor.

## Sync results

Each import creates a `SyncRun`. The results view groups and searches its per-book records independently of the bounded activity log. It renders 50 rows at a time. Dismissing the modal keeps the last run in memory. Starting a new import replaces it, and signing out or changing Amazon region clears Amazon results. Pending matches may come from earlier runs. Only the same book object can update a row when a review finishes.

Run `node scripts/obsidian/run.mjs out scripts/obsidian/results.mjs` after building to exercise a mixed My Clippings import, search, review, reopening and note navigation. The notebook scenario checks a cached Amazon book and a targeted retry.

## Sync Behavior

- An import captures the selected folder, marketplace, active templates, tracking preference, saved matches and ignored titles before any reads. The vault scan and the filename and content renderers use that snapshot. Changes in settings apply to the next run.
- The importers record results on `SyncRun` before publishing progress. Only a matching pending review can update those totals. Opening the sync window is optional.
- `src/amazonRegion.ts` defines each retail hostname, reader, product URL and preferred notebook dates. Amazon and HTML importers share the language registry in `src/languages/`. My Clippings language support lives in `@hadynz/kindle-clippings`.

- Each plugin load owns the deferred startup timer and the active import. Unload cancels outstanding work before removing listeners. The caller releases the lock in a finally block. Vault updates check the captured generation inside the write callback as well as after asynchronous reads. A write already handed to the vault may still complete.

- Login, product metadata, notebook requests and sign-out share the persistent Electron partition in `src/scraper/session.ts`. Sign-out takes the sync lock and clears storage directly on the Kindle session. Failure leaves the account state and check history intact for retry. Sign-in ends on a matching regional reader origin and protocol, closure, cancellation, a fatal load failure or five minutes without completion. A retry replaces any outstanding window. `src/scraper/notebook.ts` uses session.fetch, available in recent desktop installers. Each page has a 30-second deadline. Cancellation stops waiting and ignores late responses.
- Parse HTML with the desktop renderer’s DOMParser. Keep each document detached and scope repeated annotation IDs to their row. Jest uses jsdom for these tests only. Its parse5 override pins the patched parser on Node 24.
- The full notebook must have its validity marker. Later list fragments follow `library=list` with the already encoded token. Per-book fragments must omit that marker and contain both pagination fields. For both the library and each book, follow the next-page token even when a page contains no rows. An empty token ends pagination. A missing field, repeated cursor, HTTP partial response or annotation outside its expected row stops sync. A library or book must finish within 1,000 pages. The limit counts requests.
- **All books in my Kindle library** also pages through the reader’s `/kindle-library/search` in acquisition order. Recent order can omit books. The library returns raw JSON cursors, so encode them once. Keep only ebooks and merge by ASIN after every page succeeds. Notebook supplies overlapping books and annotations from returned titles. If the library fails, discard its partial list, finish Notebook and offer a full retry.
- Books found only in the library skip annotation requests and never enter `amazonChecks`. New notes use the normal template, layout and tracking mode. Local tracking accepts an empty list only with a matching zero count and revision. A book’s first appearance in Notebook triggers normal annotation sync by ASIN.
- Kindle Notebook can show both page and location in a single annotation header. Read the labelled page independently. Keep the row's hidden Kindle location for links and matching, even when a highlight and a note share a page.
- Amazon and file imports each index the selected folder once per run. Sync uses cached metadata where available and reads missing or inconsistent entries in batches of eight, with at most three read attempts per note. `BookIndex` matches Amazon books by ASIN and uses title plus legacy ID for notes without an ASIN. `diffBooks` selects new books, changed or unknown dates and recent activity. Single-note resync goes straight to that ASIN.
- After a successful Amazon check, `amazonChecks` in the plugin's data records the ASIN, Amazon annotation date, UTC check day and whether the notebook was empty. When a check adds nothing, the plugin remembers any different date left in the note. It leaves the note untouched. By default an empty notebook creates no file. Opting into the library can create a note for an ebook with no annotations. Logout, region changes and folder changes clear the checks.
- A matching check can skip a download once the check day is at least two calendar days past the annotation date. Missing or ambiguous notes, changed or unknown dates, interrupted checks and unavailable highlights prompt a retry. A cached empty check cannot suppress a missing note after opting into library sync. After 90 days, each run revisits up to 50 of the oldest matching checks. New and changed books have no cap. Notes without a check use the last complete Amazon library sync for recent activity. Without a verified Amazon date, the planner keeps its first-run window so upgrades do not download the whole library.
- `lastSyncBySource` stores one ISO timestamp for each source's last complete import. The Shelf uses `lastSyncDate` for overall activity, including single-note resyncs. Older vaults keep that display value. Their last selected source can be a failed attempt, so the plugin never assigns the old date to a source. A folder change clears all dates. Logout and region changes clear only the Amazon entry and per-book checks.
- On new notes, sync waits only for enabled providers referenced by the book or filename template. It checks both templates with the Nunjucks parser and keeps downloads enabled for unrecognized syntax or included templates when the setting allows downloads.
- An empty-text marker or an image without highlight text counts as unavailable, even when its attached note can be saved. Keep standalone notes distinct and leave the book eligible for another sync. The marker alone does not identify the missing content or provide an image URL.
- An explicit hidden or truncated highlight marker raises `BookExportLimitError` before the book reaches the writer. The sync discards all pages for that book, keeps its check pending and continues with the next book. Sign-in, CAPTCHA, HTTP, pagination and unexpected page errors still stop the session. A single-note resync reports the affected book and location when available.
- Export restrictions and per-book vault errors remain on the completion screen. Partial Amazon runs do not advance the last successful sync date. Retrying failed books indexes the full notebook for safe matching, then downloads only the requested ASINs. Retries update per-book checks without advancing the library timestamp. Amazon product metadata still uses a rendered window.
- Ambiguous matches and occupied filenames fail without changing those notes. Before an update, the plugin checks identity against the file on disk. It compares the contents again inside `Vault.process` to avoid losing concurrent edits. Older Obsidian versions fall back to a separate read and write, which leaves a race between the two operations.

### Book metadata

`src/metadata/options.ts` migrates the previous Amazon preference. Only an absent settings file opts into Apple Books. `src/metadata/catalogue.ts` combines results in provider order and shares rate limits and short-lived template results with the background queue. Apple requests use the main title, author and regional storefront, spaced at least three seconds apart. `matching.ts` compares title words and surnames and rejects ambiguous editions, conflicting volumes and derivative works. Amazon requires an ASIN.

`src/metadata/index.ts` schedules the queue after imports and when indexing finishes. `queue.ts` scans the destination for managed notes and yields to foreground sync. A device-local checkpoint records outcomes by note identity and creation time within the current region, destination and metadata configuration. Missing checkpoints can cause a repeat lookup. Changing configuration invalidates in-flight results. Provider errors get two more attempts after 15 and 30 seconds. The progress store drives settings, the sync window and the status bar.

`properties.ts` computes missing properties and safely extends supported YAML tag lists. The queue checks the current file and book identity, then uses `Vault.process` to reapply the patch if the file changed since the read. The patch must round-trip with the expected YAML and unchanged Markdown. `library.ts` adds metadata views only to newly generated library files.

Run `node scripts/obsidian/run.mjs out scripts/obsidian/metadata.mjs` after building to test the settings preview, a clippings import, pause and resume, background progress and written properties using a local catalogue. The UI harness disables external catalogue requests by default. `scripts/obsidian/library.mjs` checks the actual Bases views.

### Annotation identity

`includeBlockIds` defaults to false on a fresh installation. Saved settings from older versions imply true, independently of `hideBlockIds`. Only note creation consults this preference. The preview renders the selected mode and checks templates against inline references too, since the same templates may serve both kinds of notes.

For clean notes, `src/fileManager/tracking.ts` writes a JSON array of the IDs from `withBlockIds` under `<plugin directory>/tracking/`. The `kindle-tracking` property identifies a snapshot by a digest of the book identity and ordered IDs. A rename leaves the key valid. A change from a device book to an Amazon edition can use the original identity to read the old snapshot, then the new identity to stage the next one. The note itself selects the committed revision. No passage or note text is copied into tracking files.

The plugin verifies a snapshot before saving the corresponding note. A failed or cancelled note write leaves the previous revision usable. Retrying can reuse a staged file. Older snapshots remain available for rollback, so the folder grows with successful additions. A no-op writes nothing. The plugin reads the reference and count from disk before diffing to avoid stale metadata. A missing or invalid snapshot, or a nonempty note without either kind of tracking, stops that book and reports a recovery message.

Clean imports compare incoming IDs against the full recorded set. When there are additions and every tracked ID and location is available, the importer can reconstruct the old highlight block in snapshot order. Only an exact match against the entire Markdown body allows sorting the block by numeric location. The new snapshot follows the resulting order. Partial exports, unlocated rows, changed templates or edits that prevent a match fall back to appending unseen rows and retaining every old ID. Imports with no additions leave the note untouched. `scripts/obsidian/clean-markdown.mjs` exercises mixed modes, rename, edits, repeat import and missing history in a disposable vault.

New Obsidian block references retain the old checksum as a prefix. The suffix includes the starting location when available and a digest of the passage or standalone note. Identical occurrences get distinct suffixes. During updates, exact references match first. Each old reference can match only once, with visible Kindle locations taking priority. The plugin never renames existing blocks. Legacy rows with no location or other distinguishing evidence can only be matched in occurrence order.

My Clippings keeps standalone notes, including extra notes on the same passage. Amazon and My Clippings can share a note when title typography or the trailing “(Kindle Edition)” label differs and the authors agree. Distinct subtitles remain separate. Ambiguous editions stop the update, and importing device highlights into an Amazon note retains its ASIN.

### Individual highlight files

New books can opt into individual Markdown files with a shared `Book highlights.base`. The parent keeps its normal book identity and local tracking revision, plus `kindle-highlightLayout` (filename style) and `kindle-highlightFolder` (`Highlights/<name>` for books in `Books/`, a single name for older books next to `Highlights/`). Children carry `kindle-highlightId` and a wikilink in `book`. They have no book identity properties, so library and sync scans ignore them. The Base compares that link with the embedding note. Other links in a passage cannot change its membership. Opening the Base directly shows all individual passages. A successful sync upgrades the original generated Base only if its contents still match the original definition.

The individual note template wraps the formatted passage and the book backlink. It can also render highlight fields directly. Sync writes the required properties separately, so omitting the backlink in the body leaves the book relationship intact.

The writer stages the ID list first, creates the missing files, then commits the parent note and tracking pointer. A failed run can leave individual files on disk. A retry checks the target filenames for the same book link and highlight ID before choosing a numbered alternative. Existing files are never overwritten. The preview uses the same renderer and substitutes a row count for the embed in Live Preview.

Run `node scripts/obsidian/run.mjs out scripts/obsidian/individual.mjs` after building to exercise both layouts, a settings change, cross-book links, manual edits and repeat imports.

### Per-book sync results

`SyncRun` holds the most recent library import in memory. It records the source, selected folder and one outcome per discovered book. The Amazon planner distinguishes a skipped download from a completed download with zero additions. A retry records only its requested books. My Clippings records the first valid source line per group before filtering ignored titles. Unreadable entries stay in the run warning because their book identity may be unknown.

The scanner, importer and review pass the same `Book` object through the run. A map keyed by that object keeps editions distinct and prevents deferred choices from other runs changing this one. Counts and destination paths come from the existing import operations. Results require no extra network requests or note reads. A new library import replaces the run, and signing out or switching Amazon regions clears Amazon results. No results are saved to disk.

### Preventing duplicate books

My Clippings partitions records by title and normalised author **before** pairing notes or deduplicating passages. This keeps different writers’ books separate even when the title, passage and location are identical. The title checksum and existing tracking format stay unchanged.

`BookIndex.match` returns a match, a list to review, or a new book. A unique ASIN takes priority. Device books retain the original title and ID check with compatible author credits. When crossing sources, typography and a trailing Kindle Edition label can match automatically with the same author. Multiple candidates or competing editions require review.

A punctuation change or missing subtitle with the same author across sources produces a possible duplicate. For other new titles, the importer only checks histories from that author on the other source when there are at least two located passages. Two identical modern passage IDs at distinct starting locations also trigger review. Unlocated highlights, legacy checksums and personal notes cannot establish this overlap. The importer never uses either signal to choose a file automatically.

All importers translate `BookMatchError` into `syncBookReview`. Held books keep the run partial, so the last complete sync and Amazon checks cannot skip them. Other books continue. The sync modal store keeps pending highlights in memory across modal closes. A new import of the same source replaces the pending entry. Signing out or switching Amazon regions clears pending Amazon data.

`MatchReview` previews the same `DiffManager` additions used by sync. Applying choices takes the sync lock and checks the folder, edition, file and original text before updating. Each choice succeeds or fails independently. Explicit separate imports alone can allocate a numbered filename. Neither choice merges two existing notes.

`bookMatches` in plugin settings stores source and target identities, the folder, note path and display metadata. A saved choice follows a unique identity across renames. When choosing between copies of one edition, both identity and path must agree. An unresolved target returns to review. Incoming highlights and note bodies stay out of these settings. Forgetting a choice clears that preference and invalidates the relevant Amazon check.

Run `node scripts/obsidian/run.mjs out scripts/obsidian/matches.mjs` to check this flow with a disposable library. The notebook fixture also checks selection between copies of the same Amazon edition.

### Converting existing notes

The settings action and command both open `MigrationModal`. Only this tool scans Markdown, Canvas and Bases files for links to Kindle blocks. It checks references by ID across the vault, so even a matching ID in another book or an example can protect a note. It cannot check links outside those files. The initial review writes nothing.

`src/fileManager/conversion.ts` checks Obsidian’s indexed block positions, unique IDs and the saved highlight count. A legacy numeric ID needs the original single-line passage, a matching checksum and a location in the old default format. The converter uses `withBlockIds` to derive the same identity as sync. Conversion inserts one tracking property and removes the verified suffixes without rerendering the rest of the note.

`src/fileManager/migration.ts` checks links again on confirmation, verifies a full JSON backup under `<plugin directory>/migration-backups/` and stages the normal tracking snapshot. Each note commits separately through `Vault.process` with a final content check. Closing the modal stops subsequent work. The backup filename is a digest of its contents. Restore validates the backup and requires the original path and exact converted contents. No automatic cleanup runs. Exercise this flow with `node scripts/obsidian/run.mjs out scripts/obsidian/migration.mjs`.

### Kindle HTML imports

The Source menu opens a multiple-file picker. The plugin reads the selected files locally with `File.text()`, without changing the remembered My Clippings file. Each document must have a single book title and complete heading and text pairs. `src/sync/syncHtml/parseNotebook.ts` extracts text from detached documents, uses `headings.ts` to read English and German annotations directly into typed fields and keeps page and location separate. Amazon and HTML imports use the colours defined in `src/models.ts`. An adjacent note with a matching location or page attaches to the passage. Other notes stay independent.

Within a selection, group by the existing `sourceKey` and merge overlapping snapshots using `withBlockIds`. Repeat occurrences within one export keep distinct identities. An unreadable export skips that file and marks the batch partial. My Clippings and HTML share `src/sync/importFiles.ts` for ignoring books, matching, cancellation, writes and results. Run `node scripts/obsidian/run.mjs out scripts/obsidian/html.mjs` to test a mixed selection and repeat import.

### My Clippings imports

The importer parses each delimited entry separately. Unreadable entries show a count and starting line numbers. A partial run leaves the previous success date unchanged. If all records are unreadable, the import fails before scanning the vault.

My Clippings reads the selected file asynchronously and yields every 500 lines during parsing. Passage deduplication compares only rows at the same starting location and of the same type. A sweep of the sorted ranges finds unambiguous notes, then processes them in file order. HTML and clippings share stable ordering for located highlights while leaving unlocated rows in their original slots.

The plugin sends the original metadata line, title and body to the public `parseClipping` API in `@hadynz/kindle-clippings`. The library owns recognition of annotation types, pages, locations, ranges and dates. Add new My Clippings language rules and fixtures in that library. Keep integration tests here for mixed-language files, including cases where labels and dates use different languages.

The plugin retains source line tracking, grouping, duplicate detection and pairing. A note can attach to a single containing location range even if it appears first.

Incoming highlights with numeric locations are ordered by starting location. For books with block IDs, the importer can insert before a later known location even when a device export omits passages already in the note. Existing Markdown stays in place, including manually rearranged passages. Unlocated rows retain their relative order. New Kindle links use the start of a range and require an ASIN.

### Offline sync check

Run `node scripts/obsidian/run.mjs obsidian-screenshots scripts/obsidian/session.mjs` to verify sign-out with a synthetic cookie, import dates and the signed-in settings row. The scenario uses a disposable vault and needs no account.

Run `npm run build` and then `node scripts/obsidian/run.mjs obsidian-screenshots scripts/obsidian/notebook.mjs` on a machine with Obsidian and Xvfb. The test points only the disposable vault's plugin copy at a local notebook and turns off product metadata. It exercises cancellation and retry, both levels of pagination, repeat request counts, a date change with identical highlights, the first highlight in an empty notebook, expired authentication, an export limit on the second page and a targeted retry, image-only highlights with and without a note, unavailable metadata, duplicate notes and preservation of personal text and properties. Live Amazon behavior needs a separate check.

Run `node scripts/obsidian/run.mjs obsidian-screenshots scripts/obsidian/clippings.mjs` to verify folder selection, partial imports, insertion order, user edits and repeat imports. The test intercepts repeated clicks in Obsidian before they reach an external app. Verify actual navigation separately in Kindle for Windows.

Run `node scripts/obsidian/run.mjs obsidian-screenshots scripts/obsidian/remember-clippings.mjs` to test a real file handle across plugin reload, a missing file, cancellation and forgetting the selection. This check supplies the file in browser storage and replaces the operating system picker.

See the [roadmap](roadmap.md) for known gaps and validation before release.

## Properties Format (v2.0.0)

- Files use Obsidian's native properties/frontmatter format (introduced in PR #328)
- For unreadable Kindle YAML, discovery reserves a single surviving ASIN so the note can be matched even after a rename. Amazon sync can recover the specific collapsed seven-field legacy header from #407 only when the identity, count and all saved block references agree with the download. The normal guarded vault write commits the new properties and any additions together. Other malformed headers get recovery instructions. An ambiguous or missing ASIN stops discovery to prevent duplicate imports.
- Migration is a **manual command**: `Kindle: Migrate properties to new format`
- Backward compatible — plugin reads both old and new format
- No automatic migration prompt on startup (potential future enhancement)

## Adding a notebook language

1. Put the definition and its spec together in `src/languages/`. Use `satisfies` with the types in `types.ts` to check the fields at the definition. Combine types with `&` when the language supports both dates and labels.
2. Register the definition once in `src/languages/index.ts`. The Amazon scraper uses every definition with `PositionLabels` (page and location). HTML imports require `NotebookLabels`, which also includes highlight, note and colour labels. Supply plural forms when the export uses them.
3. For regional dates, implement `NotebookDates` and pass the registered language to the relevant marketplace in `src/amazonRegion.ts`. Return an invalid date for unrecognised input so the registry can try English. Cover the marketplace in `amazonRegion.spec.ts`.

## Amazon Regions

`src/amazonRegion.ts` defines the region options. The storefront identifies a region in settings. The Kindle store hostname determines book links and metadata requests, and the reader URL determines sign-in and notebook requests.

Poland (`amazon.pl`) shares the Global Kindle store and notebook. [Amazon Poland’s Kindle listing](https://www.amazon.pl/kindle-paperwhite-2024/dp/B0CFPWLGF2) directs e-book purchases to Amazon.com. Polish notebook dates use the parser in `src/languages/polish.ts` with the usual English fallback.
