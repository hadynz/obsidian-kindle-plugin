import {
  fileNameTemplateVariables,
  fileTemplateVariables,
  highlightTemplateVariables,
} from './templateVariables';
import { AuthorsTemplateVariables, authorsTemplateVariables } from './templateVariables';

describe('authorsTemplateVariables', () => {
  it('Breaks one author correctly', () => {
    const variables = authorsTemplateVariables('Michael Port');
    expect(variables).toEqual<AuthorsTemplateVariables>({
      author: 'Michael Port',
      authorsLastNames: 'Port',
      firstAuthorFirstName: 'Michael',
      firstAuthorLastName: 'Port',
      secondAuthorFirstName: undefined,
      secondAuthorLastName: undefined,
    });
  });

  it('Breaks two authors correctly', () => {
    const variables = authorsTemplateVariables('Robert Kegan and Lisa Laskow Lahey');
    expect(variables).toEqual<AuthorsTemplateVariables>({
      author: 'Robert Kegan and Lisa Laskow Lahey',
      authorsLastNames: 'Kegan-Lahey',
      firstAuthorFirstName: 'Robert',
      firstAuthorLastName: 'Kegan',
      secondAuthorFirstName: 'Lisa',
      secondAuthorLastName: 'Lahey',
    });
  });

  it('Breaks three authors correctly', () => {
    const variables = authorsTemplateVariables(
      'Vicki Robin, Joe Dominguez, And Mr. Money Mustache'
    );
    expect(variables).toEqual<AuthorsTemplateVariables>({
      author: 'Vicki Robin, Joe Dominguez, And Mr. Money Mustache',
      authorsLastNames: 'Robin_et_al',
      firstAuthorFirstName: 'Vicki',
      firstAuthorLastName: 'Robin',
      secondAuthorFirstName: 'Joe',
      secondAuthorLastName: 'Dominguez',
    });
  });
});

it('leaves a missing annotation date empty across days and template types', () => {
  const entry = { title: 'Example', id: '1', author: 'Author' };
  jest.useFakeTimers();
  try {
    for (const day of ['2026-01-01', '2026-01-03']) {
      jest.setSystemTime(new Date(day));
      for (const lastAnnotatedDate of [undefined, new Date(NaN)]) {
        const book = { ...entry, lastAnnotatedDate };
        expect(fileNameTemplateVariables(book, {}).lastAnnotatedDate).toBeUndefined();
        expect(
          fileTemplateVariables({ book, highlights: [] }, '').lastAnnotatedDate
        ).toBeUndefined();
        expect(
          highlightTemplateVariables({ id: '1', text: 'Quote' }, book).lastAnnotatedDate
        ).toBeUndefined();
      }
    }
  } finally {
    jest.useRealTimers();
  }
});
