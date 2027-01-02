# Changelog

What users will notice in each version. The notes under a version become its GitHub release.
Older versions are on the [releases page](https://github.com/hadynz/obsidian-kindle-plugin/releases).

## 3.13.0

### Import Kindle books without highlights

Choose **Settings → Kindle Highlights → Sync → Books to import → All books in my Kindle library** to create notes for ebooks you haven’t highlighted yet, including unread books. The library search skips samples. Kindle Notebook still supplies highlights from samples and returned books.

You can start writing in a book note right away. When you make your first highlight, the next sync adds it to the same book and keeps your edits. This works with both note layouts.

**Books with highlights** remains the default. Switching back keeps the notes you’ve already imported.

## 3.12.1

### German Kindle HTML exports

You can now import Kindle HTML notebooks with German headings. The plugin recognises highlight colours, pages and locations, and attaches notes to matching passages. If you previously saw “Unsupported annotation heading” for a German export, select the file again to import it.

## 3.12.0

### New books go in Books/

Keep using your current **Save to** folder. New book notes now go in a `Books/` subfolder, including books with all their highlights in one note. If you use **One note per highlight**, individual passages go in `Highlights/<book name>/` alongside the `Books/` folder. Existing notes stay where they are.

### Customise individual highlight notes

Open **Settings → Kindle Highlights → Templates → Highlight note** to edit and preview the layout. The default places the book link above the formatted passage. Use `{{ bookLink }}` and `{{ highlight }}` to rearrange them, or build your own layout with fields like `{{ text }}` and `{{ note }}`. Changes apply only to new highlight notes.

### Browse highlights across books

Opening `Book highlights.base` directly now shows all individual highlights in your vault. Each book’s embedded table still shows only its own passages. The next successful sync updates the original Base if you haven’t customised it.

## 3.11.0

### Kindle sync for Poland

Choose **Poland (amazon.pl)** in **Settings → Kindle Highlights → Sync → Amazon region**. Sign-in, highlights and Kindle book details use Amazon.com. Sync recognises Polish dates, page numbers and locations, and still reads English notebook entries.

## 3.10.1

### Amazon sync

Sync can now repair a damaged header in an older Kindle note when the book details and every saved highlight reference match Amazon. Your note text and personal edits stay in place. If sync can’t safely repair the header, it shows the file path and explains how to restore or recreate the note.

## 3.10.0

### One note per highlight

You can now keep each passage in its own Markdown note. Turn on **One note per highlight** under **Notes and highlights** to create linked passages and a table in each new book using Obsidian Bases. Existing books keep their layout.

### Highlight order

When you add a highlight from an earlier chapter, notes without block IDs can now put it in reading order. Sync still adds new highlights at the end if the import is incomplete, locations are missing or the plugin can’t reproduce the existing note exactly.

### Amazon sync

Amazon sync now continues through empty pages when Amazon indicates more books or highlights are available. This fixes a library sync failure reported on Amazon Japan.

## 3.9.0

### Kindle library

Browse your book notes with Obsidian Bases. Switch between a table, a bookshelf and views sorted by highlight date or count. New installations create `Kindle Library.base` when the first book is saved with Bases enabled. If you’re upgrading, choose **Settings → Kindle Highlights → Library → Create library**. You can customise the library without losing your changes on the next sync.

## 3.8.0

### My Clippings file access

**If you use Remember the last file, select `My Clippings.txt` once more after upgrading.** Your next import will ask you to choose the file so Obsidian can grant read access. The plugin now remembers your selection on this device without storing the full path. Choose **Settings → Kindle Highlights → Sync → Forget file** to clear it.

- One-time imports read only the file you choose. The plugin no longer uses Node’s filesystem module.
- You can cancel while the plugin processes a large clippings file.

### Sync and notes

- Each source keeps its own last successful import date. **Settings → Sync** shows the last full Amazon sync after you complete one on this version. File imports, retries and single-book resyncs leave that date unchanged.
- Changes to the destination, templates and formatting take effect on the next import. An import already in progress keeps the settings it started with.
- Disabling the plugin cancels pending startup and sync work, including a waiting Amazon window.
- If Obsidian cannot clear your Amazon session, the plugin tells you so you can retry signing out without losing your sync history.
- Templates leave unknown annotation dates blank. Existing filenames stay the same. The legacy book layout now shows the publication date when available.
- The plugin now uses Obsidian’s built-in YAML tools to read and write note properties.

## 3.7.1

- Sync now preserves personal writing between horizontal rules at the start of a note’s body. This works with both local tracking and inline block IDs.
- **Migrate properties to new format** keeps newer Kindle properties and skips notes with conflicting book identities or edits made during migration.

These fixes protect future writes. If an earlier sync moved text into numbered properties, recover the original paragraph from a backup or Obsidian’s file recovery history.

## 3.7.0

### Import Kindle notebooks from HTML

You can now import highlights and personal notes from the Kindle app, including personal documents missing from your online Kindle Notebook. No Amazon sign-in is needed for file imports.

Choose **Kindle HTML export** under **Source**, then **Choose HTML files**. Select one or more `.html` or `.htm` files. Each file should contain one book with English **Highlight** and **Note** headings. The passages themselves can be in any language.

- Overlapping exports with the same title and author are combined in one import. Import again to add new passages and keep your edits.
- If a file cannot be read, the other files still import. Open **Sync details** for the filename and reason.
- When a highlight has a page number but no Kindle location, the built-in format can now show the page.

Thanks to @ceselder for the original importer proposal in #230.

### Other improvements

- The focus outline now follows the rounded corners of **Source** and **Save to**.
- The [updated user guide](https://github.com/hadynz/obsidian-kindle-plugin/blob/3.7.0/docs/guide.md) covers all three import methods, book matching and backups.

## 3.6.1

- Amazon sync keeps attached notes and continues with the rest of the book when a highlight contains only an image. Sync results count unavailable highlights even when their notes were saved. Open the original in Kindle to see missing images or tables.
- Amazon imports keep page numbers separate from Kindle locations when both appear in an annotation header. Kindle links still use the location.
- German My Clippings imports now pair personal notes with their highlights, even when the note comes first. Existing Markdown stays unchanged.
- **Restore Chinese line breaks** now recognises spaces and tabs after 。！？…」』）】. Thanks to @ProudBenzene for the punctuation rule.
- The plugin now uses Obsidian’s built-in HTML parser to read Amazon pages. This removes six flagged packages from the production dependency tree.

## 3.6.0

- Browse the results of an Amazon sync or My Clippings import by outcome, or search for a book. See why a book was skipped, where its highlights went and what changed. Open the note or review a possible match directly from the book.
- Reopen the latest results from the sync window during the same session.

## 3.5.0

### Review possible duplicates

- When a book might already be in your vault, sync sets it aside and continues with the rest. Choose **Review matches** to compare titles, authors and highlight counts before applying changes.
- Add missing highlights to an existing note, keep the books separate or skip a book. Sync can remember your choice. To forget it, open **Settings → Kindle Highlights → Library → Book matches**.
- My Clippings now keeps books by different authors separate even when they share a title.

### Remove block IDs from existing notes

- Open **Settings → Kindle Highlights → Notes and highlights → Review notes** to preview and select notes to convert. The plugin skips notes with linked or unverifiable IDs. Check links from outside your vault before converting.
- Converted notes use local tracking. New highlights go at the end of the note. If you sync across devices, include the plugin’s `tracking` folder.
- The plugin saves the full text of each original note in `migration-backups`. Use **Review backups** to restore converted notes that are still unchanged at their original paths.

## 3.4.1

- When Amazon hides or shortens a highlight because of an export limit, sync now skips that book and continues with the rest of your library. Your existing note stays unchanged.
- The summary names the affected book and shows the Kindle location when available. Choose **Retry failed books** if the complete highlights become available.
- Thanks to [@kenchan](https://github.com/kenchan) for identifying the problem and adding book and location details in [#371](https://github.com/hadynz/obsidian-kindle-plugin/pull/371).

## 3.4.0

- Open **Preview** from any Kindle Highlights settings page, or choose **Pop out** to keep a sample note alongside your settings. See the filename, rendered note or Markdown change as you edit.
- Find all formatting options directly in **Notes and highlights**. Library now shows the example filename only when you open the preview.
- Switch between **Filename**, **Book** and **Highlight** on one Templates page. Try edits before saving, discard a draft or choose **Use built-in format** and keep your template for later.

## 3.3.0

- Settings now open on a single page with shortcuts to Library, Sync, Notes and highlights, and Templates. See the current folder, Amazon region and formatting choices at a glance.
- Open **Notes and highlights → Preview note** to try a sample book. Each template editor has a live preview below the code. Your saved settings and notes stay in place.
- Find re:read for iPhone at the top of settings and documentation, release notes and support links under **About**.

## 3.2.1

- Kindle Highlights now requires Obsidian Desktop 1.8.7 or later. Users on earlier versions can keep Kindle Highlights 3.2.0.
- Find Kindle Highlights through settings search on Obsidian 1.13.0 and later.
- Sync now scans only the selected highlights folder. Ignoring and deleting a book follows your vault’s trash preference.

## 3.2.0

- New installations now import highlights without adding block IDs such as `^ref-123` to your passages. New highlights are appended to the end of each note.
- Upgrading keeps your current settings and existing notes intact. To change how future books are imported, go to **Settings → Kindle Highlights → Notes → Include block IDs**. Turn it on to link to individual passages and insert new highlights in reading order.
- For books without block IDs, a single `kindle-tracking` property points to local import history. The plugin stores highlight IDs in its `tracking` folder. If the history is missing or damaged, sync skips that book and explains how to recover it.
- **Using multiple devices?** Update the plugin on each device before syncing. Include the plugin’s `tracking` folder in your vault backups and transfers. Older versions may duplicate highlights in books without block IDs.

## 3.1.1

- Fixed the errors flagged by Obsidian’s automated community plugin review. Your existing notes, templates and sync settings stay in place.
- Added checks before each release to catch similar problems earlier.

## 3.1.0

- Preview filenames, highlights and personal notes with sample books in **Settings → Kindle Highlights**. Switch between Live Preview and Markdown without changing your vault.
- Choose simple formatting options or edit a custom template. **Use simple settings** keeps your template for later. Upgrading preserves your existing layouts and templates.
- Kindle block IDs are now hidden by default in Live Preview. Edit a line or switch to Source mode to see them. The IDs stay in your files so links and repeat imports keep working.
- Optionally remove text in parentheses from filenames, including full-width parentheses, and restore Chinese line breaks in highlights. Thanks to @ProudBenzene for the proposals in #332 and #333.
- Check your Amazon notebook URL and see where extra book details come from. You can also remember your last My Clippings file on this device. Its path stays out of synced settings.
- Find [re:read for iPhone](https://hady.geek.nz/reread/) in **About Kindle Highlights**, even if you dismissed it on Shelf.

## 3.0.1

- The Re:read link in Shelf now tells the website that you came from Obsidian. Everyone gets the same link. It contains no personal, vault or book information.

## 3.0.0

- The new Shelf shows your recent books, highlight counts and last successful sync. Follow progress as you import and retry just the Amazon books that failed.
- Browse, search and create vault folders from the sync window or settings. Changing the destination leaves your existing notes in place.
- Amazon sync follows every page of your Kindle notebook and skips unnecessary downloads on repeat runs. If you close the sign-in window, you can try again right away.
- The plugin checks book identity before updating a note and flags ambiguous matches. Repeated passages and standalone notes stay distinct, and existing block links keep working.
- My Clippings imports readable entries even if some are malformed, reports the affected lines and uses Kindle locations to put new highlights in reading order.
- Shelf includes a dismissible link to [Re:read for iPhone](https://hady.geek.nz/reread/), a companion app for your Kindle highlights.

## 2.3.2

- Amazon login now stays inside the plugin's window instead of opening your browser. Thanks to @joswr1ght (#338).
- The sidebar icon now pulses during a sync for everyone who installs from Obsidian.
