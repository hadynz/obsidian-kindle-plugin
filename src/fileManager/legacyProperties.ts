import type { KindleFrontmatter } from '~/models';
import { splitFrontmatter } from '~/utils/frontmatter';
import { hash } from '~/utils/hash';

// #407: only recover the complete seven-field legacy block. Don't extract
// IDs from arbitrary invalid YAML or discard extra properties or comments.
export function recoverLegacyProperties(text: string):
  | {
      properties: KindleFrontmatter;
      content: string;
    }
  | undefined {
  const block = splitFrontmatter(text);
  if (!block) return;
  const header =
    /^kindle-sync:\r?\n([^\r\n]+)\r?\nasin: ([A-Z0-9]{10})\r?\n([^\r\n]+)\r?\n$/.exec(
      block.yaml
    );
  if (!header) return;
  const [, identity, asin, details] = header;
  const titleLine = /^bookId: '(\d{1,5}) title: '(.+)$/.exec(identity);
  const info =
    /^lastAnnotatedDate: '(\d{4}-\d{2}-\d{2}) bookImageUrl: '(https:\/\/m\.media-amazon\.com\/images\/I\/[\w+.-]+) highlightsCount: (\d{1,9})$/.exec(
      details
    );
  if (!titleLine || !info) return;
  const [, bookId, names] = titleLine;
  const [title, author, extra] = names.split(' author: ');
  const [, lastAnnotatedDate, bookImageUrl, count] = info;
  if (
    !title ||
    !author ||
    extra !== undefined ||
    title !== title.trim() ||
    author !== author.trim() ||
    /: | #/.test(author) ||
    hash(title) !== bookId ||
    !window.moment(lastAnnotatedDate, 'YYYY-MM-DD', true).isValid()
  )
    return;
  return {
    properties: {
      bookId,
      title,
      author,
      asin,
      lastAnnotatedDate,
      bookImageUrl,
      highlightsCount: Number(count),
    },
    content: block.content,
  };
}
