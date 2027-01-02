# Kindle Highlights

[![Latest release](https://img.shields.io/github/v/release/hadynz/obsidian-kindle-plugin)](https://github.com/hadynz/obsidian-kindle-plugin/releases/latest)
[![CI](https://github.com/hadynz/obsidian-kindle-plugin/actions/workflows/main.yml/badge.svg)](https://github.com/hadynz/obsidian-kindle-plugin/actions/workflows/main.yml)
[![MIT licence](https://img.shields.io/badge/licence-MIT-blue)](LICENSE)

Bring your Kindle highlights and personal notes into [Obsidian](https://obsidian.md). Each book gets a Markdown note you can edit, link and organise. Sync again to add new passages while keeping your edits.

**[Install Kindle Highlights](https://obsidian.md/plugins?id=obsidian-kindle-plugin)** · [User guide](docs/guide.md) · [Release notes](CHANGELOG.md)

<p align="center">
  <img src="docs/images/kindle-library.png" width="390" alt="Kindle Highlights in light mode with 12 books and 288 highlights, ready to sync into the Kindle folder">
  <img src="docs/images/book-details.png" width="390" alt="Book sync result in dark mode for The Way of Kings, with 18 highlights already tracked and 3 added from a Kindle HTML export">
</p>

> **Reading on iPhone?** We built **re:read** so you can revisit your Kindle and CrossPoint highlights on the go and export them to Obsidian or Notion. Bring your own AI key to ask questions across books, like _What do my favourite novels say about leadership?_ [Try re:read for iPhone →](https://hady.geek.nz/reread/?utm_source=github)

## Get started

1. In **Obsidian Desktop 1.8.7 or later**, open **Settings → Community plugins → Browse**. Search for **Kindle Highlights**, then install and enable it.
2. Run **Kindle Highlights: Sync highlights** from the command palette, or click the book icon in the ribbon.
3. Choose a **Source** below. Under **Save to**, choose or create a folder in your vault.
4. Start the import. Open a results group, select a book and choose **Open note**.

## Choose a source

| If you have…                                                             | Choose                          | How it works                                                                                                                    |
| ------------------------------------------------------------------------ | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Books listed in your [Kindle Notebook](https://read.amazon.com/notebook) | **Amazon Kindle**               | Sign in to your Amazon region. You can also sync when Obsidian starts.                                                          |
| A Kindle e-reader                                                        | **My Clippings.txt**            | Connect it by USB and select `My Clippings.txt` from the device. This can include books you added yourself.                     |
| Notebooks exported from a Kindle app                                     | **Kindle HTML export** (3.7.0+) | Select one or more `.html` or `.htm` files. Each file should contain one book with English **Highlight** and **Note** headings. |

To import ebooks without highlights, choose **Settings → Kindle Highlights → Sync → Books to import → All books in my Kindle library**. This includes unread ebooks. [How library sync works](docs/guide.md#amazon-kindle).

Both file imports work without an Amazon sign-in. If a personal document is missing from Kindle Notebook, try exporting it from your Kindle app or using your e-reader’s clippings file.

## Make the notes yours

Open **Settings → Kindle Highlights** and choose **Preview**. Try a filename, switch passages to quotes, or give your own notes a callout. **Pop out** keeps the preview visible as you change settings. For finer control, edit the [Nunjucks templates](docs/guide.md#settings).

Changes to filenames and book layouts apply to new notes. Highlight formatting applies to new passages. The plugin leaves your existing writing in place.

You can add genres, reader ratings and publication years to book notes. Save genres as a list, tags or links, then browse them in [Obsidian Bases](docs/guide.md#browse-your-kindle-library). [Choose metadata providers and properties](docs/guide.md#book-metadata).

## When you sync again

- **Find a book.** Search the results by title, author, ASIN or note path. Each book shows where the highlights went and what changed. Choose **View last sync results** during the same session.
- **Review possible duplicates.** When the plugin is unsure which note to update, it sets the book aside. [Review matches](docs/guide.md#review-possible-book-matches) to use an existing note, keep the book separate or skip it.
- **Back up your import history.** New installations keep highlight IDs in `.obsidian/plugins/obsidian-kindle-plugin/tracking/` by default. Include that folder when backing up or moving your vault. [How tracking and block IDs work](docs/guide.md#how-kindle-highlights-remembers-imports).

## Privacy and support

On new installations, **Apple Books** receives book titles and authors for metadata lookups, including file imports. You can turn it off before importing in **Settings → Kindle Highlights → Book metadata**. Upgrading keeps your Amazon preference and leaves Apple Books off.

Amazon sync keeps a sign-in session in Obsidian. Other installed plugins may be able to access it. To end the session, choose **Settings → Kindle Highlights → Sync → Sign out**. [Network and file access](docs/guide.md#network-and-file-access)

[Missing a book or highlight?](docs/guide.md#troubleshooting) · [Report an issue](https://github.com/hadynz/obsidian-kindle-plugin/issues/new/choose) · [Contribute](CONTRIBUTING.md)

If Kindle Highlights helps you make more of what you read, you can [sponsor the project](https://github.com/sponsors/hadynz) or [buy me a coffee](https://www.buymeacoffee.com/hadynz).
