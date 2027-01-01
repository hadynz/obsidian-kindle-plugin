import { mergeFrontmatter, readFrontmatter } from '~/utils';

describe('Setting frontmatter', () => {
  it('Merge a single, existing frontmatter value', () => {
    const yamlContent = (value: string | number) => {
      return `---
tag: source/book
bookId: ${value}
---

# Content
## Heading 1
## Heading 2
`;
    };

    const newBookId = 'ABC456';
    const fileContent = yamlContent('ABC123');
    const actual = mergeFrontmatter(fileContent, { bookId: newBookId });

    const expected = yamlContent(newBookId);
    expect(actual).toEqual(expected);
  });

  it('Merge multiple existing frontmatter values', () => {
    const yamlContent = (value1: string | number, value2: string | number) => {
      return `---
bookName: ${value1}
tag: source/book
bookId: ${value2}
---

# Content
## Heading 1
## Heading 2
`;
    };

    const fileContent = yamlContent('My Book', 'Book1234');
    const actual = mergeFrontmatter(fileContent, {
      bookName: 'New Book',
      bookId: 'NewBook1234',
    });

    const expected = yamlContent('New Book', 'NewBook1234');
    expect(actual).toEqual(expected);
  });

  it('Add new frontmatter values to an existing empty frontmatter block', () => {
    const originalYamlContent = `---
---

# Content
## Heading 1
## Heading 2
`;

    const yamlContent = (key: string, value: string) => {
      return `---
${key}: ${value}
---

# Content
## Heading 1
## Heading 2
`;
    };

    const actual = mergeFrontmatter(originalYamlContent, {
      bookName: 'New Book',
    });

    const expected = yamlContent('bookName', 'New Book');
    expect(actual).toEqual(expected);
  });

  it('Insert new frontmatter to string without any frontmatter', () => {
    const originalYamlContent = `# Content
## Heading 1
## Heading 2
`;

    const expectedYamlContent = `---
bookName: New Book
---
# Content
## Heading 1
## Heading 2
`;

    const actual = mergeFrontmatter(originalYamlContent, {
      bookName: 'New Book',
    });

    expect(actual).toEqual(expectedYamlContent);
  });

  it('omits missing properties but keeps empty strings, zero, false and existing values', () => {
    const merged = mergeFrontmatter('---\ntitle: Original\n---\nBody', {
      title: null,
      stats: { missing: null, absent: undefined, count: 0, finished: false, label: '' },
    });
    expect(merged).toContain('title: Original');
    expect(merged).toContain('count: 0');
    expect(merged).toContain('finished: false');
    expect(merged).toContain("label: ''");
    expect(merged).not.toMatch(/missing|absent/);
  });

  it('Frontmatter with undefined values does not throw exception', () => {
    expect(() => {
      mergeFrontmatter('', {
        'kindle-sync': {
          lastAnnotatedDate: undefined,
        },
      });
    }).not.toThrow();
  });
});

it.each(['\n', '\r\n'])('keeps the full body after template properties with %j', (eol) => {
  const fields = ['---', 'rating: 4', 'summary: |', '  one', '  two', '---', ''].join(eol);
  const body = ['---', 'title: personal text', '---', 'Journal entry'].join(eol);
  const result = mergeFrontmatter(fields + body, { 'kindle-title': 'Example' });
  expect(readFrontmatter(result)).toEqual({
    data: { rating: 4, summary: 'one\ntwo\n', 'kindle-title': 'Example' },
    content: body,
  });
  expect(mergeFrontmatter(result, { 'kindle-title': 'Example' })).toBe(result);
});

it.each(['---\nProse\n---\nBody', '---\nProse', '---\n# Title', '---example\nBody', ''])(
  'keeps a template without a property mapping intact (%#)',
  (body) => {
    const result = mergeFrontmatter(body, { 'kindle-title': 'Example' });
    expect(readFrontmatter(result).content).toBe(body);
  }
);
