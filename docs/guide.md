# Kindle Highlights user guide

[Installation and first import](../README.md#get-started) · [Settings](#settings) · [Import history](#how-kindle-highlights-remembers-imports) · [Troubleshooting](#troubleshooting) · [Privacy](#network-and-file-access)

## Import highlights

Open **Kindle Highlights: Sync highlights** from the command palette. Choose **Save to** to browse your vault or create a folder with **New folder**. Select **Use this folder** to confirm. Changing the destination leaves existing notes where they are.

New book notes go in `Books/` under the selected destination. If you choose `Reading`, for example, you’ll find new books in `Reading/Books/`. Existing notes stay where they are.

The plugin looks for existing notes in the selected folder and its subfolders. If you choose **Vault root**, it checks top-level notes and notes directly inside `Books/`. Keep using the same destination when you switch sources so the plugin can find matching books.

### Amazon Kindle

Choose your store under **Settings → Kindle Highlights → Sync → Amazon region**. The setting shows the notebook URL for that region. Supported stores include the US, Canada, the UK, Germany, France, Italy, Spain, the Netherlands, India and Japan.

For Poland, choose **Poland (amazon.pl)**. Kindle books and sign-in use Amazon.com, so you should see your highlights in [Kindle Notebook](https://read.amazon.com/notebook). If your Kindle books are registered to another store, choose that store instead.

Select **Amazon Kindle** and sign in when prompted. By default, **Books with highlights** imports the highlights and notes available in Kindle Notebook. For personal documents, try one of the file imports below.

To include ebooks without highlights, open **Settings → Kindle Highlights → Sync → Books to import** and choose **All books in my Kindle library**. The next Amazon sync can create many book notes, including unread ebooks. The library search skips samples. Kindle Notebook still supplies any annotations from samples or books you’ve returned.

You can write in a book note before making your first highlight. When the book appears in Kindle Notebook, sync adds the highlight to that book using its existing layout. Switching back to **Books with highlights** keeps the notes already in your vault.

If Amazon can’t load the full library, sync continues with Kindle Notebook. Choose **Retry sync** to check the library again.

Enable **Sync on startup** to check Amazon when Obsidian opens. To stop an import, choose **Cancel sync**. Notes already saved stay in your vault.

The sync window shows your latest successful activity across all sources. **Settings → Sync** shows the last full Amazon sync. File imports, single-book resyncs and targeted retries leave that Amazon date unchanged. After upgrading, the Amazon date appears once you complete a full sync.

If you attach a note to a passage you already imported, a later sync can skip that note. Sync identifies the passage independently of its attached note and preserves edits in your vault. Copy a later note manually if needed.

### My Clippings.txt

Connect your Kindle by USB and select `My Clippings.txt` from its documents folder. This file can include notes from books you added to the device yourself. Highlights you made in another Kindle app may be missing.

Turn on **Sync → Remember the last file** to reuse the file on this device. If you saved a file before version 3.8.0, select it once more after upgrading to grant read access. If the file is missing or access expires, Obsidian may ask for permission or prompt you to choose the file again. Choose **Forget file** to clear the selection.

### Kindle HTML export

Save the HTML notebook exports from your Kindle app on your computer. Choose **Kindle HTML export → Choose HTML files** and select one or more `.html` or `.htm` files. This option is available from version 3.7.0.

- Each file should contain one book with English **Highlight** and **Note** headings. Titles, passages and personal notes can be in any language.
- The plugin combines overlapping exports with the same title and author in a single import. It keeps page numbers separate from Kindle locations and preserves standalone notes.
- An unreadable file is skipped in full. The other files still import. Check **Sync details** for the filename and reason.
- To add new passages, export again and select the updated files. The plugin does not watch the files for changes.

## Browse your Kindle library

On a new installation, the first book you save creates `Kindle Library.base` in your highlights folder if [Obsidian Bases](https://obsidian.md/help/bases) is enabled. If you already use Kindle Highlights, choose **Settings → Kindle Highlights → Library → Create library**. You can use it straight away without importing your books again.

Open the file and select a view from the menu at the top.

- **All books** links to each book note and shows the author, highlight count and last highlight date.
- **Bookshelf** shows cards with covers when available. Opening this view can load cover images from Amazon.
- **Recently highlighted** lists books with a known highlight date, newest first.
- **Most highlighted** sorts books by highlight count.
- **By author** groups books by author. **By genre** groups them by the first saved genre and shows the full list alongside it. With genre tags, it uses tags under `books/`.
- **Highest rated** and **Recently published** sort books with a known rating or publication year, highest or newest first.

If your library predates these views, rename the existing Base and choose **Create library** to generate a fresh copy. Your customised Base and notes stay intact.

Bases finds book notes by their Kindle properties across your vault, including older notes and books you move. Change the views or add your own. The plugin leaves the file alone after creation, even if you rename, move or delete it. **Create library** always looks in the current highlights folder and can create another copy if you moved the original.

If the library option is missing, use Obsidian 1.9.10 or newer and enable **Settings → Core plugins → Bases**. You can still sync without Bases.

## Keep individual highlights in separate notes

By default, each book gets one Markdown note. To link, tag and annotate passages individually, enable **Settings → Core plugins → Bases** and turn on **Kindle Highlights → Notes and highlights → One note per highlight**. Choose **Book + location** or **Location only** for the filenames. Use **Preview** to see a sample book and highlight before syncing.

This applies to new books across Amazon, My Clippings and Kindle HTML. A book with 100 highlights creates 101 Markdown notes. Existing books keep their layout and naming choice, even if you change the setting later.

- Open `Book highlights.base` directly to browse all individual highlights in the vault. A successful sync updates the original, unmodified Base from earlier versions. If you customised it, your filters and views stay intact.
- Open the book note to browse its highlights in location order. Click a passage to open its note, edit the tags or add your own writing. Link to other books and passages freely. Only the **book** property determines which table contains the passage.
- Individual notes live under `Highlights/<book note name>/` in the destination. For missing locations, filenames use the page number or “Highlight”. Repeated names get a numbered suffix. An attached Kindle comment stays with its passage.
- The book template’s `{{ highlights }}` field embeds the shared `Book highlights.base`. The **passage** property supplies the text in the table. Editing the note body leaves that property unchanged.
- **Templates → Highlight note** controls the body of each new individual note. The built-in template places the book link (`{{ bookLink }}`) above the formatted passage (`{{ highlight }}`). For a custom layout, use `{{ text }}`, `{{ note }}`, `{{ location }}` and other fields directly. **Use built-in format** restores the default layout. Changes apply only to newly created notes.
- Keep the properties at the top of book and highlight notes. Sync uses them to identify notes, and Bases uses them to link passages to books. Obsidian controls how these properties appear.
- Sync adds unseen passages and leaves existing highlight files alone, including your edits and deletions. Keep the book’s Kindle properties and [local tracking history](#back-up-your-import-history) intact. **Ignore and delete this book** leaves the individual files in your vault.

## Check a sync result

Select a group such as **Updated** or **Unchanged**, or search by title, author, ASIN or note path. Select a book to see how the plugin chose its note, how many highlights it found and how many it added. **Open note** takes you to the Markdown file.

For Amazon, **First seen** identifies the notebook page where the book appeared. Books found only through the library show **Kindle library** as the source. If the annotation date hasn’t changed, the plugin can skip the download. In that case you’ll see the reason instead of highlight counts. A retry shows only the books you retried.

For My Clippings, **First entry** gives the first line where the plugin recognised that book. If entries were skipped, the summary lists their starting lines.

**View last sync results** reopens the latest run until the next sync or plugin restart. Signing out or changing Amazon region clears Amazon results.

## Review possible book matches

If a book could match more than one note, the plugin continues with the rest of the import. Choose **Review matches** to compare the title, author and shared highlights. If you see several candidates, choose a path to check the counts for that note.

- **Use existing note** adds missing highlights and keeps your edits.
- **Keep separate** creates a new note, adding a number if the filename is taken.
- **Skip for now** leaves this book untouched. **Review later** lets you return during the same session. After a restart, sync again to rebuild the list.

Choose **Review choices**, check the summary, then select **Apply choices**. Clear **Remember this choice for future syncs** for a one-time decision. To forget a saved choice for the current folder, open **Settings → Kindle Highlights → Library → Book matches → Manage**. Forgetting a choice leaves both notes intact.

## Settings

Open **Settings → Kindle Highlights**. Settings search is available in Obsidian 1.13.0 and later.

- **Library** controls the folder and filename. You can remove text in parentheses, including full-width parentheses. To ignore books, enter one title or phrase per line. Matching ignores case and includes partial titles. You can also right-click a synced book to ignore it.
- **Sync** controls the Amazon region, books to import, startup sync and remembered clippings file.
- **[Book metadata](#book-metadata)** controls the providers and properties used to organise your books.
- **Notes and highlights** controls the style and spacing of passages, personal notes, Kindle links, a metadata section in the note body, Chinese line breaks and block IDs. For a blank line between passages, set **Between highlights** to **Space**.
- **Templates** lets you customise filenames, book notes and individual highlights with [Nunjucks](https://mozilla.github.io/nunjucks/). Choose **Use template** to activate your draft. **Use built-in format** switches back to the standard controls. **Load saved template** reopens your custom draft.

Choose **Preview** to experiment with a sample book. Switch between **Live Preview** and **Markdown**, or choose **Pop out** to keep the preview visible as you change sections. Closing settings also closes the preview.

Filename and book layout changes apply to new notes. Highlight formatting applies to newly imported passages. Existing notes stay in place.

## Book metadata

Open **Settings → Kindle Highlights → Book metadata**. **Preview** shows a sample note and the properties your selection would add.

| Provider    | How it finds a book                                                                          | Available properties                                        |
| ----------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Apple Books | Searches by title and author in the region selected under Sync. Works with file imports too. | Genres, average reader rating out of five, publication year |
| Amazon      | Looks up the ASIN in your regional Kindle store. Skips books without one.                    | Publisher, page count, publication year                     |

New installations start with Apple Books enabled and Amazon off. Upgrades keep your previous Amazon choice, including **Off**, and leave Apple Books off. When both providers return a year, Apple Books takes priority. Turn both off to skip metadata lookups.

### Choose how to save genres

- **Properties** adds a list such as `Fantasy` and `Adventure` to `kindle-genres`.
- **Tags** adds tags such as `#books/fantasy` to the note’s tags and keeps existing tags.
- **Links** puts links such as `[[Fantasy]]` in `kindle-genres`. You can follow a link to create a genre note.

The other properties are `kindle-rating`, `kindle-publicationYear`, `kindle-publisher` and `kindle-pages`. The plugin adds missing properties to book notes only. It leaves existing values, note text and individual highlight files alone. Changing a format does not convert previous values or remove old tags.

### Check progress

After an import or a change to your metadata choices, the plugin checks eligible book notes in your destination, including existing books. You can also choose **Fetch metadata** in settings. Ignored titles are skipped. The sync window shows the current book and progress. Choose **Continue in background** and click the Kindle status in the footer to reopen it. **Pause** and **Resume** control metadata independently of highlights. Unfinished work resumes when you reopen Obsidian.

**View activity** lists unmatched books and failures. A book may have no confident match or only some properties available. The plugin retries provider errors twice. Choose **Retry failed** to try failed lookups again or **Refresh all** to recheck the library, including books without matches. Refreshing still preserves existing values.

### Use metadata in a template

Book note templates can use `{{ genres | default([]) | join(", ") }}`, `{{ rating }}`, `{{ ratingCount }}`, `{{ description }}`, `{{ appleBooksUrl }}` and `{{ publicationYear }}`. Amazon also supplies `isbn`, `pages`, `publicationDate`, `publisher` and `authorUrl` when available. Test optional fields with a condition such as `{% if rating %}Rated {{ rating }}/5{% endif %}`.

Property switches control what gets added to the top of each note. A template can still request fields from enabled providers. Creating a new note waits for lookups the template needs. Background checks never regenerate the note body or filename.

## How Kindle Highlights remembers imports

**Include block IDs** is off by default for new installations. Changing it in **Notes and highlights** affects books you import for the first time. Existing books keep their tracking method.

- **Off** keeps generated IDs out of the text. When a sync adds highlights, it puts them in reading order if the import includes every previous passage, each has a Kindle location and the note body still matches the template. This can also put previously appended passages back in order. If the plugin can’t verify the order or the text, it adds new highlights at the end. Your edits and deletions stay intact.
- **On** adds an Obsidian block ID to each passage. You can link to the passage from another note. These IDs also let the plugin insert new highlights in reading order when it has suitable positions. **Hide block IDs in Live Preview** reveals an ID when you edit its line. Source mode always shows the IDs.

### Back up your import history

For books without block IDs, the `kindle-tracking` property in each note points to a list of imported IDs in the plugin’s `tracking` folder. Those lists contain no passages or personal notes. You can rename the note without losing its history.

Keep `.obsidian/plugins/obsidian-kindle-plugin/tracking/` with your vault backups. Include it when moving the vault or syncing between devices and keep a copy before uninstalling. Update the plugin on each device because older versions may duplicate highlights. If the history is missing or damaged, the plugin leaves that book untouched. Restore the folder from a backup or the device that last imported the book and retry.

### Remove block IDs from existing notes

Open **Settings → Kindle Highlights → Notes and highlights → Review notes** or run **Remove or restore Kindle block IDs** from the command palette. This local check looks for links in Markdown, Canvas and Bases files across the vault.

1. Expand **Preview** to inspect a sample. The plugin skips a note if it finds a link to one of its block IDs or cannot verify the IDs. Check any links from outside the vault yourself.
2. Deselect books you want to keep as they are. Choose **Convert** to back up the selected notes and move their IDs into local tracking. Your preference for new books stays the same.
3. To undo a conversion, open **Review backups → Restore**. Automatic restore requires an unchanged converted note at its original path. If you edited, moved or synced the note, recover the original text manually from the backup.

**Migration backups contain the full text of your original notes, including personal writing.** Each JSON file in the plugin’s `migration-backups` folder records the `path` and `original` text. The files stay there until you remove them or uninstall the plugin. Keep the separate `tracking` folder for future imports.

## Troubleshooting

| What happened                                    | What to check                                                                                                                                                                                 |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A book is missing                                | Check the selected Amazon region and notebook, the file you imported, ignored titles and pending matches. A personal document may only be available through a file import.                    |
| Amazon could not display a highlight             | Check the original in Kindle for images or tables. The plugin keeps readable notes and continues with the book.                                                                               |
| Amazon reports an export limit                   | A hidden or truncated highlight causes the plugin to skip that book and leave its note unchanged. Other books continue. If the full passage becomes available, choose **Retry failed books**. |
| A Kindle link only works once                    | Some desktop readers ignore a second location in an open book. Close the Kindle app and try the next link. See [#330](https://github.com/hadynz/obsidian-kindle-plugin/issues/330).           |
| A template change hasn’t updated past highlights | The plugin preserves existing Markdown. Check **Preview** to see how new passages will look.                                                                                                  |

If you [report an issue](https://github.com/hadynz/obsidian-kindle-plugin/issues/new/choose), include the source, operating system, plugin version, Obsidian version and steps to reproduce it. Review logs and samples for private text, paths, account details and cookies before sharing them.

## Network and file access

- **Apple Books.** When enabled, the plugin sends the main title and author to Apple’s search service with a storefront country based on your region. This includes local imports. It does not send highlights, annotations, vault paths or account credentials.
- **Metadata progress.** Obsidian stores a checkpoint on this device with book identifiers, title, author, file path and creation time, lookup outcomes, settings, pause state and last check time. It contains no passages or personal notes.
- **Amazon.** The plugin signs in to the selected regional store and reads Kindle Notebook. Choosing **All books in my Kindle library** also requests the ebook list from the regional Kindle reader. The plugin can also load book covers and optional product metadata from Amazon. Other plugins, including plugins in other vaults, may be able to access the Amazon session until it expires. Select **Settings → Kindle Highlights → Sync → Sign out** after importing, or use a file import. Read [Obsidian’s guidance on plugin security](https://obsidian.md/help/plugin-security).
- **Local files.** File imports read the files you choose, which can be outside your vault. If you enable **Remember the last file** for My Clippings, the plugin stores a file handle locally on that device. It requests read access only. The handle stays out of synced settings. The plugin searches your selected destination for existing notes.
- **Logs and templates.** **Copy log** writes to your clipboard only when you choose it. The plugin does not read the clipboard. Templates compile locally. Only use templates you trust.
- **re:read.** The sync window and settings link to the iPhone app’s website with `utm_source=obsidian`. The link contains no book, vault or account details.
