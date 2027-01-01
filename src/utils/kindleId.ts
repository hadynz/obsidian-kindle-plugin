export const HighlightIdBlockRefPrefix = '^ref-';
// Older notes may have a custom suffix. Read them for matching, but
// hide and convert only the plugin's own, narrower set of IDs below.
export const renderedReference = /(?:^|\s)\^ref-([\w-]+)\s*$/;

// Only the legacy numeric checksum and the location-aware IDs written by withBlockIds.
// Leave user-defined block references, links and surrounding Markdown untouched.
export const kindleId =
  /(?:^|[ \t])\^(ref-\d{1,5}(?:-(?:l\d+|x)-[a-f0-9]{20}(?:-\d+)?)?)(?=[ \t]*\r?$)/;
