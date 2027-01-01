# Contributing to Kindle Highlights

For bug reports, include your Obsidian version, plugin version, operating system and the steps to reproduce the problem. For imports, say whether you used Amazon, My Clippings or a Kindle HTML export. Remove personal notes, account identifiers, cookies and sign-in details from examples and logs.

## Running the checks

Use Node 24. Run `npm ci` from the repository root, then `npm run verify`. This checks TypeScript, Svelte, the Obsidian review rules, tests and the production build.

## Opening a pull request

- Start from `master`. Describe the user-visible change and how you tested it.
- Include a regression test for a bug fix. Use fictional highlights and a disposable vault when testing imports.
- Attach screenshots for visible changes. Check both light and dark themes.
- Keep the version unchanged unless preparing a release.

See [Build and release](docs/build-and-release.md) for local testing and the directory review process.
