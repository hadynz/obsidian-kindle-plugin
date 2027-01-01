import nunjucks from 'nunjucks';

import { sb } from '~/utils';
import { HighlightIdBlockRefPrefix } from '~/utils/kindleId';

type Parser = nunjucks.parser.Parser;
type Nodes = typeof nunjucks.nodes;

function parseBlock(parser: Parser, tag: string) {
  parser.nextToken();
  const args = parser.parseSignature(null, true);
  parser.advanceAfterBlockEnd(tag);
  const body = parser.parseUntilBlocks(tag, 'end' + tag);
  parser.advanceAfterBlockEnd();
  return { args, body };
}

export class TrimAllEmptyLinesExtension implements nunjucks.Extension {
  tags = ['trim'];

  parse(parser: Parser, nodes: Nodes): nunjucks.nodes.CallExtension {
    const { args, body } = parseBlock(parser, 'trim');
    return new nodes.CallExtension(this, 'run', args, [body]);
  }

  run(_context: unknown, bodyCallback: () => string): nunjucks.runtime.SafeString {
    const content = bodyCallback()
      .replace(/(^[ \t]*\n)/gm, '')
      .trim();
    return new nunjucks.runtime.SafeString(content);
  }
}

// Filters wrap their input in the first argument. Follow that chain so a
// filtered {{ text }} gets the same block reference as a plain passage.
function firstValue(node: nunjucks.NodeType): string | undefined {
  const child = 'children' in node ? node.children?.[0] : undefined;
  if (!child) return undefined;
  if ('args' in child && child.args instanceof nunjucks.nodes.NodeList)
    return firstValue(child.args);
  return 'value' in child && typeof child.value === 'string' ? child.value : undefined;
}

export class BlockReferenceExtension implements nunjucks.Extension {
  tags = ['blockref'];
  private lineNumber?: number;

  parse(parser: Parser, nodes: Nodes): nunjucks.nodes.CallExtension {
    const { args, body } = parseBlock(parser, 'blockref');
    const variable = args.children[0];
    if (!variable || !('value' in variable))
      parser.fail('Expected a block reference variable');
    this.lineNumber = body.children.find(
      (node) => firstValue(node) === variable.value
    )?.lineno;
    return new nodes.CallExtension(this, 'run', args, [body]);
  }

  run(
    context: { ctx: Record<string, string> },
    _needle: string,
    highlightId: string,
    bodyCallback: () => string
  ): string | nunjucks.runtime.SafeString {
    const rendered = bodyCallback();
    if (this.lineNumber == null) return rendered;

    const buffer = sb(rendered);
    const blockRef = HighlightIdBlockRefPrefix + context.ctx[highlightId];
    const content = buffer.getLine(this.lineNumber + 1) + ' ' + blockRef;
    buffer.replace({ line: this.lineNumber, content });
    return new nunjucks.runtime.SafeString(buffer.toString());
  }
}
