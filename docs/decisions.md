# Decisions & Deferred Work — obsidian-kindle-plugin

Tracking key decisions made and work explicitly deferred for future sessions.

---

## Active Decisions

### Native Obsidian behaviour

Kindle Highlights uses Obsidian’s built-in features and documented extension points. When a requested behaviour would require overriding Obsidian’s interface or relying on its internal structure, explain the limitation and leave the choice to the reader. This keeps the plugin independent of changes to themes and internal markup.

Book and highlight properties are standard Markdown frontmatter. Sync and Bases rely on the stored values. Obsidian controls how those properties appear. The plugin must leave the reader’s display preferences alone and must not offer per-note hiding, CSS snippets or other workarounds. Test book and highlight views with Obsidian’s default property display.

### PR #274 — MD5 Book IDs (Deferred)

**Decision**: Do not merge. Breaking change that alters how books are identified.
**Reason**: Existing users have highlight files keyed by the current ID scheme. Merging would orphan those files unless a migration path is built.
**Next step**: Design a migration strategy before reconsidering.

### Properties Migration UX (Deferred)

**Decision**: Migration remains a manual command (`Kindle: Migrate properties to new format`). No automatic prompt on startup.
**Reason**: Owner wants to think about the right UX before committing to an approach.
**Options to consider**:

- One-time notice on startup when old-format files are detected
- Settings tab banner
- Do nothing — power users find it via command palette

### Minimum Obsidian version

Kindle Highlights 3.2.1 requires Obsidian Desktop 1.8.7. Users on older versions can keep 3.2.0. The settings search integration is available on Obsidian 1.13.0 and later.

### `versions.json` Backfill (Low Priority)

**Decision**: Historical version entries are missing. Not urgent.
**Reason**: Only matters for users on very old Obsidian versions trying to install specific plugin versions.

## Deferred Work

| Item                       | Reason                           | Priority |
| -------------------------- | -------------------------------- | -------- |
| Issue triage (75 open)     | Dedicated session needed         | High     |
| PR #274 (MD5 book IDs)     | Breaking change, needs migration | Medium   |
| `minAppVersion` update     | Needs Obsidian version research  | Low      |
| Automatic migration prompt | UX design pending                | Low      |
| Backfill `versions.json`   | Cosmetic, not blocking           | Low      |
