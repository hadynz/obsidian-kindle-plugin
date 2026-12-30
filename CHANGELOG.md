# Changelog

What users will notice in each version. The notes under a version become its GitHub release.
Older versions are on the [releases page](https://github.com/hadynz/obsidian-kindle-plugin/releases).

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
