// Only the legacy numeric checksum and the location-aware IDs written by withBlockIds.
// Leave user-defined block references, links and surrounding Markdown untouched.
export const kindleId =
  /(?:^|[ \t])\^(ref-\d{1,5}(?:-(?:l\d+|x)-[a-f0-9]{20}(?:-\d+)?)?)(?=[ \t]*\r?$)/;
