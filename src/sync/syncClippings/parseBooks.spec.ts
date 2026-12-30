import fs from 'fs';

import { parseBooks } from './parseBooks';

describe('Chinese My Clippings timestamps', () => {
  afterEach(() => jest.restoreAllMocks());

  const readClippings = (content: string) => {
    jest.spyOn(fs, 'readFileSync').mockReturnValueOnce(content);
    return parseBooks('My Clippings.txt');
  };

  it.each([
    ['2022年12月17日星期六 下午5:11:41', '2022-12-17T17:11:41.000Z'],
    ['2021年8月28日 上午1:47:38', '2021-08-28T01:47:38.000Z'],
    ['2024年2月29日 周四 上午12:00:00', '2024-02-29T00:00:00.000Z'],
    ['2024年1月1日 下午12:00:00', '2024-01-01T12:00:00.000Z'],
    ['2024年12月31日 星期二', '2024-12-31T00:00:00.000Z'],
    ['2024年01月01日', '2024-01-01T00:00:00.000Z'],
  ])('imports %s in the same UTC convention as other clippings', (input, expected) => {
    const [book] = readClippings(
      ['Book', '- 您在位置 #1 的标注 | 添加于 ' + input, '', 'Text', '=========='].join('\n')
    );
    expect(book.highlights[0].createdDate).toEqual(new Date(expected));
  });

  it('leaves invalid Chinese dates unset', () => {
    const [book] = readClippings(
      'Book\n- 您在位置 #1 的标注 | 添加于 2023年2月29日\n\nText\n=========='
    );
    expect(book.highlights[0].createdDate).toBeUndefined();
  });

  it('preserves dates in titles, highlights and notes across mixed-language entries', () => {
    const date = '2022年12月17日星期六 下午5:11:41';
    const title = 'Book ' + date;
    const header = '- 您在位置 #1 的标注 | 添加于 ' + date;
    const [book] = readClippings(
      [
        title + ' (Author)',
        header,
        '',
        'Highlight',
        header,
        '==========',
        title + ' (Author)',
        '- 您在位置 #1 的笔记 | 添加于 ' + date,
        '',
        date,
        '==========',
        title + ' (Author)',
        '- Your Highlight on Location 2 | Added on Monday, January 2, 2023 1:00:00 PM',
        '',
        'Other',
        '==========',
      ].join('\r\n')
    );
    expect(book.book.title).toBe(title);
    expect(book.highlights).toHaveLength(2);
    expect(book.highlights[0]).toMatchObject({
      text: 'Highlight\n' + header,
      note: date,
      location: '1',
    });
    expect(book.highlights[1].createdDate).toEqual(new Date('2023-01-02T13:00:00.000Z'));
  });
});
