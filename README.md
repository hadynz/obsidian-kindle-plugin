# Kindle Highlights

![CI/CD status](https://github.com/hadynz/obsidian-kindle-plugin/actions/workflows/main.yml/badge.svg)
![GitHub release (latest by date)](https://img.shields.io/github/v/release/hadynz/obsidian-kindle-plugin)

Sync your Kindle notes and highlights directly into your [Obsidian][1] vault.

Requires Obsidian Desktop 1.8.7 or later. Settings search is available on Obsidian 1.13.0 and later.

## Sync Methods

### Amazon's Kindle Reader

Sync from the cloud any ebooks that you've purchased directly from Amazon. The plugin will
screen scrape your highlights from [Amazon's Kindle Reader][4] and continuously keep them in sync.

This method will not work for highlights from books, articles, PDFs, and personal documents
not purchased from Amazon (see next method).

### Kindle Device (My Clippings)

Sync your highlights by uploading your `My Clippings.txt` file stored on your Kindle device.
This file includes highlights, bookmarks and notes for any book on your Kindle regardless
if it has been purchased via Amazon.

You can extract your `My Clippings.txt` file by plugging it into your computer using USB.

![](https://user-images.githubusercontent.com/315585/117566330-39a78000-b10a-11eb-834f-52b90ccda1ac.gif)

### Kindle HTML exports

If your Kindle app lets you export a notebook as HTML, save the files on your computer. This also works for personal documents that appear in your app but are missing from Amazon’s online notebook.

1. Open **Kindle Highlights** in Obsidian Desktop and choose **Kindle HTML export** under **Source**.
2. Check **Save to**, then select **Choose HTML files**. You can select several `.html` or `.htm` files at once.
3. Review the results. If a file was skipped, open **Sync details** for its name and the reason.

Each file should contain one book with English **Highlight** and **Note** headings. The book and annotation text can be in any language. Files with the same title and author are combined in one import. Export and select the files again to add new passages. Existing passages and your edits stay in place.

## Features

- **Continuous, automatic syncing** — One button press to sync your highlights using your Amazon account via [Amazon's Kindle Reader][4]. Subsequent syncing will do an intelligent diff and bring in any new highlights without impacting any edits that you've done to your highlights file.

- **Clear sync progress + cancellation** — During sync, the plugin shows a ribbon + status bar indicator, rich step-by-step progress messages, and a detailed activity log you can copy for debugging. You can also cancel an in-progress sync (it will stop after the current step/book completes).

- **Images and tables** — Kindle Notebook sometimes omits the highlighted content. Sync counts unavailable highlights in the results, keeps any readable notes and continues with the book. Open the original in Kindle to view the image or table.
- **Kindle export limits** — If Amazon hides or cuts off a highlight, sync skips that book and continues with the rest of your library. Your existing note stays unchanged. The summary shows the book and location when available. If the full highlight becomes available, choose **Retry failed books**.

- **Sync non-Amazon books** — Sync your highlights by uploading your `My Clippings.txt` file from your Kindle device

- **Enriched metadata** — Download extra book details from your regional Amazon store when your templates use them. Turn this off under **Sync**.

- **Powerful, flexible templating with preview** — Customise your highlights and file names to your liking by configuring your own template using the [Nunjucks][2] templating language with live preview. Available template variables include `publicationDate`, `lastAnnotatedDate`, `authorUrl`, and more.

- **Sync on startup** — Optionally sync your highlights automatically when Obsidian starts (Amazon sync only)

- **Obsidian Properties format** — Book metadata is stored using Obsidian's native properties/frontmatter format. A migration command is available for notes created with older versions of the plugin.

- **Multiple Amazon regions** — Supports Amazon stores worldwide: Global (amazon.com), Canada, France, Germany/Swiss/Austria, India, Italy, Japan, Netherlands, Spain, and UK

- **Book ignore list** — Exclude specific books from syncing by entering partial titles in settings. You can also right-click any synced book note to quickly ignore it or ignore and delete it.

- **Safe filename handling** — Book titles with special characters are automatically sanitised to work with Obsidian's file system requirements

## Check a sync result

After a sync or file import, select a group or search by title, author, ASIN or note path. Select a book to see what happened, how the plugin chose the note and how many highlights it found, already tracked and added. Choose **Open note** to go there.

- Amazon results show the Kindle Notebook page where the book first appeared. When the annotation date is unchanged, the plugin can skip the download. In that case it explains why and leaves out the counts. A retry only lists the books you retried.
- My Clippings results show the first line for each recognised book. If a book is missing, check the summary for skipped entries and compare the title with your file.

Choose **View last sync results** in the sync window to reopen the latest run. The plugin keeps these results in memory until the next sync or plugin restart. Signing out or changing Amazon region also clears Amazon results.

## Review possible book matches

If an import might duplicate a book, sync sets it aside and continues with the others. Choose **Review matches** to compare the incoming title, author and highlights with an existing note. If several notes look similar, select one by its path to see the counts for that note.

- **Use existing note** adds only missing highlights and keeps your edits.
- **Keep separate** creates a new note. If the filename is taken, the plugin adds a number.
- **Skip for now** leaves the book untouched. **Review later** lets you reopen the review from the sync window during this session. After restarting Obsidian, sync again to rebuild the list.

Check the summary and choose **Apply choices** to write the changes. Clear **Remember this choice for future syncs** to decide just this once. Saved choices apply in the selected highlights folder. To forget a choice, open **Settings → Kindle Highlights → Library → Book matches → Manage**. Forgetting a choice leaves your notes intact. Review never combines or deletes existing notes.

## Settings

Open **Settings → Kindle Highlights**. Choose **Preview** on any page to see how a sample filename and note change as you edit. Choose **Pop out** to keep the preview in a separate window as you move between sections. Pick a book and switch between **Live Preview** and **Markdown** without importing anything. Closing settings closes the preview.

| Section                  | What you can change                                                                                                                                                                                                |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Library**              | Browse or create a folder, choose a filename style and optionally remove text in parentheses, including full-width parentheses. To ignore books, enter one title or phrase per line. Matching is case-insensitive. |
| **Sync**                 | Check the Amazon store and notebook URL, sync on startup, download book details or remember your last My Clippings file on this device.                                                                            |
| **Notes and highlights** | Choose plain, quoted or marked highlights, customise spacing and personal notes, and show or hide Kindle location links. Set book details, Chinese line breaks and block IDs here too.                             |
| **Templates**            | Customise the filename, book or highlight with [Nunjucks][2]. **Use template** activates your draft. **Use built-in format** keeps a copy that you can reopen with **Load saved template**.                        |

Existing notes stay in place. Filename and book layout changes apply to new notes. Highlight formatting applies to newly imported passages.

### How Kindle Highlights remembers imports

New installations start with **Include block IDs** turned off. If you upgrade, your current settings and notes stay as they are. Changing this switch under **Settings → Kindle Highlights → Notes and highlights** only affects books you import for the first time.

- **Off** keeps passages free of generated block IDs. The first import follows the source order. Later imports append new highlights at the end of the note, including passages from earlier in the book. Editing or deleting a passage in Obsidian keeps it from being imported again.
- **On** adds an Obsidian block ID to each highlight so you can link to it from another note. These IDs also let sync insert additions in reading order. **Hide block IDs in Live Preview** reveals the ID when you edit the line. Source mode always shows the IDs.

**Back up your import history.** For books without block IDs, one `kindle-tracking` property in each note points to the list of imported highlight IDs. The plugin stores these lists in its `tracking` folder, normally `.obsidian/plugins/obsidian-kindle-plugin/tracking/`. They contain no passages or personal notes. You can rename the note without losing its history.

If you use multiple devices, keep the plugin up to date on each device and include that folder when copying or syncing the vault. Older versions cannot recognise these notes and may duplicate highlights. Keep a copy of the folder before uninstalling the plugin. If the history is missing or damaged, sync leaves that book untouched. Restore the tracking folder from a backup or the device that last imported the book, then retry.

### Remove block IDs from existing notes

Open **Settings → Kindle Highlights → Notes and highlights → Review notes**, or run **Remove or restore Kindle block IDs** from the command palette. The plugin checks your highlights folder and looks for block links in Markdown, Canvas and Bases files across the vault. This runs locally and only when you open the tool.

1. Expand **Preview** to see a sample change. The plugin skips a whole note if it finds a link to one of its IDs or cannot verify the IDs. Check links from outside the vault yourself.
2. Deselect any books you want to keep as they are. Choose **Convert** to back up the selected notes and move their IDs into local tracking. Later syncs append new highlights to those notes. This leaves your **Include block IDs** preference for new books unchanged.
3. To undo a conversion, open **Review backups** and choose **Restore**. The plugin only restores notes that still match the converted copy at the original path. If you edited, moved or synced a note, you can recover the original text manually from the backup.

Backups contain **the full text of each original note**, including personal writing. They stay in the plugin’s `migration-backups` folder as JSON files until you remove them or uninstall the plugin. Each file records the note’s `path` and `original` text. The separate `tracking` folder is still required for future syncs.

## Network and file access

- Amazon sync signs in to your regional Amazon store to read your Kindle notebook. It can also fetch book details and cover images from Amazon. No Amazon account is needed for My Clippings imports.
- HTML imports read the selected files locally. The plugin does not remember their paths or require an Amazon login.
- My Clippings reads the text file you select, which can be outside the vault. If you choose to remember the file, the plugin saves its path on this device.
- The sync window and the top of **Settings → Kindle Highlights** include a static promotion for [re:read for iPhone](https://hady.geek.nz/reread/). Opening the link sends a fixed `utm_source=obsidian` referral tag to the website. The link contains no book, vault or account details.

- To find existing notes, the plugin checks Markdown files in your highlights folder and its subfolders. If you select the vault root, it checks only notes at the top level.
- **Copy log** writes the sync log to your clipboard when you click it. The plugin does not read your clipboard.
- The template editor uses Nunjucks to compile custom templates locally. Only use templates you trust.

## Known Considerations

### Security

If you choose to sync your highlights via Amazon's online Kindle Reader, it is important to note
that by logging in to your Amazon account via Obsidian your Amazon session becomes available to
any other plugin across your vaults until your session expires.

You can mitigate this risk by logging out after every sync (from settings) or using the offline
method of syncing by uploading your `My Clippings.txt` file instead.

### Export Limits

For several reasons (see [here][5] and [here][6]) the Kindle platform can sometimes limit the amount
of highlighted text that can be exported from a particular book. This limit varies from book to book and depends on whether the book was purchased from Amazon or has DRM protection. There is currently no known alternative to work around this.

### Kindle App Links

Some versions of the Kindle desktop app have been reported to ignore links to a new location
while the book is already open (see [issue #330](https://github.com/hadynz/obsidian-kindle-plugin/issues/330)).
If this happens, close the Kindle app and then open the next highlight link.

## Say Thanks

If you like this plugin and would like to buy me a coffee, you can!

[<img src="https://cdn.buymeacoffee.com/buttons/v2/default-violet.png" alt="BuyMeACoffee" width="140">](https://www.buymeacoffee.com/hadynz)

[![GitHub Sponsors](https://img.shields.io/github/sponsors/hadynz?style=social)](https://github.com/sponsors/hadynz)

## License

[MIT](LICENSE)

[1]: https://obsidian.md
[2]: https://mozilla.github.io/nunjucks
[3]: https://github.com/pjeby/hot-reload
[4]: https://read.amazon.com/notebook
[5]: https://help.readwise.io/article/47-why-are-my-kindle-highlights-truncated-ellipses#:~:text=Publishers%20require%20Amazon%20to%20place,the%20book%20will%20be%20truncated.
[6]: https://brian.carnell.com/articles/2018/route-around-amazon-kindles-ridiculous-limits-on-highlights-exporting-with-bookcision/
