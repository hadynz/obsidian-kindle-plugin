// Keep remote markup in a detached document. Never insert it into Obsidian.
export function parseHtml(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}
