import type { BookHighlight } from '~/models';
import bookTemplate from '~/rendering/templates/bookTemplate.njk';
import defaultHighlightTemplate from '~/rendering/templates/defaultHighlightTemplate.njk';

import FileRenderer from './fileRenderer';

describe('FileRenderer', () => {
  describe('validate', () => {
    it.each([null, undefined])('should return true for %s template', (template) => {
      const renderer = new FileRenderer('', '');
      expect(renderer.validate(template)).toBe(true);
    });
  });

  describe('render', () => {
    it('renders the book and separate highlight links to their respective locations', () => {
      const bookHighlight: BookHighlight = {
        book: { id: '1', title: 'Book', author: 'Author', asin: 'A1234' },
        highlights: [
          { id: 'H1', text: 'First highlight', location: '100' },
          { id: 'H2', text: 'Second highlight', location: '200' },
          { id: 'H3', text: 'Third highlight', location: '300-305' },
        ],
      };
      const renderer = new FileRenderer(bookTemplate, defaultHighlightTemplate);
      const content = renderer.render(bookHighlight);

      expect(content).toContain('[Kindle link](kindle://book?action=open&asin=A1234)');
      expect(content).toContain('[100](kindle://book?action=open&asin=A1234&location=100)');
      expect(content).toContain('[200](kindle://book?action=open&asin=A1234&location=200)');
      expect(content).toContain(
        '[300-305](kindle://book?action=open&asin=A1234&location=300)'
      );
    });

    describe('file template variables', () => {
      const bookHighlight: BookHighlight = {
        book: {
          id: 'id01',
          title: 'My book title: extended description',
          author: 'Taylor Smith',
          asin: 'id02',
          url: 'https://example.org/book',
          imageUrl: 'https://example.org/cover.jpg',
          lastAnnotatedDate: new Date(2022, 3, 4),
        },
        metadata: {
          isbn: 'id03',
          pages: '83',
          publicationDate: '2019-09-17T00:00:00.000Z',
          publisher: 'Example Press',
          authorUrl: 'https://example.org/book',
        },
        highlights: [
          {
            id: 'id04',
            text: 'highlighted text',
          },
        ],
      };

      it.each([
        ['{{id}}', ''],
        ['{{title}}', 'My book title'],
        ['{{longTitle}}', 'My book title: extended description'],
        ['{{asin}}', bookHighlight.book.asin],
        ['{{url}}', bookHighlight.book.url],
        ['{{imageUrl}}', bookHighlight.book.imageUrl],
        ['{{lastAnnotatedDate}}', '2022-04-04'],
        ['{{isbn}}', bookHighlight.metadata.isbn],
        ['{{pages}}', bookHighlight.metadata.pages],
        ['{{publicationDate}}', bookHighlight.metadata.publicationDate],
        ['{{publisher}}', bookHighlight.metadata.publisher],
        ['{{authorUrl}}', bookHighlight.metadata.authorUrl],
        ['{{highlightsCount}}', '1'],
      ])('template variable "%s" evaluated as "%s"', (template, expected) => {
        const renderer = new FileRenderer(template, '');
        expect(renderer.render(bookHighlight)).toBe(expected);
      });
    });

    describe('file template variables works for null values', () => {
      const bookHighlight: BookHighlight = {
        book: {
          id: 'id05',
          title: 'My book title: extended description',
          author: 'Taylor Smith',
        },
        metadata: {},
        highlights: [
          {
            id: 'id06',
            text: 'highlighted text',
          },
        ],
      };

      it.each([
        ['{{asin}}', ''],
        ['{{url}}', ''],
        ['{{imageUrl}}', ''],
        ['{{lastAnnotatedDate}}', ''],
        ['{{isbn}}', ''],
        ['{{pages}}', ''],
        ['{{publicationDate}}', ''],
        ['{{publisher}}', ''],
        ['{{authorUrl}}', ''],
        ['{{highlightsCount}}', '1'],
      ])('template variable "%s" evaluated as "%s"', (template, expected) => {
        const renderer = new FileRenderer(template, '');
        expect(renderer.render(bookHighlight)).toBe(expected);
      });
    });

    it('Simple render of a minimalist file template', () => {
      const bookHighlight: BookHighlight = {
        book: {
          id: 'id07',
          title: 'My book title: extended description',
          author: 'Taylor Smith',
        },
        metadata: {
          publisher: 'Example Press',
        },
        highlights: [
          {
            id: 'H1',
            text: 'highlighted text',
          },
          {
            id: 'H2',
            text: 'another piece of text',
          },
        ],
      };

      const fileTemplate = `
# {{title}}

## Metadata
- Author:: {{author}}
- Publisher:: {{publisher}}
- Highlights count:: {{highlightsCount}}

## Highlights
{{highlights}}
`;

      const renderedContent = `
# My book title

## Metadata
- Author:: ${bookHighlight.book.author}
- Publisher:: ${bookHighlight.metadata.publisher}
- Highlights count:: 2

## Highlights
- highlighted text ^ref-H1
- another piece of text ^ref-H2
`;

      const renderer = new FileRenderer(fileTemplate, '- {{text}}');
      expect(renderer.render(bookHighlight)).toBe(renderedContent);
    });

    it('Simple render works without optional metadata', () => {
      const bookHighlight: BookHighlight = {
        book: {
          id: 'id08',
          title: 'My book title: extended description',
          author: 'Taylor Smith',
        },
        highlights: [],
      };

      const fileTemplate = `
# {{title}}

## Metadata
- Author:: {{author}}
- Publisher:: {{publisher}}.

## Highlights
{{highlights}}
`;

      const renderedContent = `
# My book title

## Metadata
- Author:: ${bookHighlight.book.author}
- Publisher:: .

## Highlights

`;

      const renderer = new FileRenderer(fileTemplate, '- {{text}}');
      expect(renderer.render(bookHighlight)).toBe(renderedContent);
    });
  });
});
