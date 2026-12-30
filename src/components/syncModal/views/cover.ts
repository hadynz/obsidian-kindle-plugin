// Cover URLs can come from editable note properties. Only load Kindle artwork.
export function isKindleCover(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return (
      protocol === 'https:' &&
      /\.(media-amazon\.com|images-amazon\.com|ssl-images-amazon\.com|amazon\.com)$/.test(
        hostname
      )
    );
  } catch {
    return false;
  }
}
