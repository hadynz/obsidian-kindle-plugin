import { parseBooks } from './parseBooks';

function readClippings(content: string, onWarning?: (message: string) => void) {
  const parser = parseBooks(content, onWarning);
  let step = parser.next();
  while (!step.done) step = parser.next();
  return step.value;
}

describe('Chinese My Clippings timestamps', () => {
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

describe('German My Clippings metadata', () => {
  const entry = (label: string, content: string, title = 'Example (Person)') =>
    [
      title,
      '- Meine ' + label + ' | Hinzugefügt am Dienstag, 26. November 2013 um 19:56:11 Uhr',
      '',
      content,
      '==========',
      '',
    ].join('\r\n');

  it('pairs notes preceding their highlight at the end of a German location range (#221)', () => {
    const [book] = readClippings(
      entry('Notiz auf Seite 11 | Position 161', 'Comment A') +
        entry('Markierung auf Seite 11 | Position 155-161', 'Passage A') +
        entry('Notiz auf Seite 25 | Position 376', 'Comment B') +
        entry('Markierung auf Seite 25 | Position 373-376', 'Passage B')
    );
    expect(book.highlights).toMatchObject([
      { text: 'Passage A', note: 'Comment A', page: '11', location: '155' },
      { text: 'Passage B', note: 'Comment B', page: '25', location: '373' },
    ]);
  });

  it('keeps page-only and standalone notes separate without changing titles or text', () => {
    const title = 'Meine Notiz auf Seite 11';
    const [book] = readClippings(
      entry('Notiz bei Position 17', 'Meine Markierung', title) +
        entry('Markierung auf Seite 23', 'Meine Notiz', title)
    );
    expect(book.book.title).toBe(title);
    expect(book.highlights).toMatchObject([
      { text: '', note: 'Meine Markierung', location: '17', page: undefined },
      { text: 'Meine Notiz', page: '23', location: undefined },
    ]);
    const [authored] = readClippings(
      entry('Notiz auf Seite 23', 'Comment') + entry('Lesezeichen auf Seite 24', '')
    );
    expect(authored.highlights).toMatchObject([
      { note: 'Comment', page: '23', location: undefined },
    ]);
  });
});

it('parses German labels with a Chinese timestamp without translating the note', () => {
  const [book] = readClippings(
    'Book\n- Meine Notiz auf Seite 3 | Position 8 – 9 | 添加于 2024年1月2日\nNotiz auf Seite 2'
  );
  expect(book.highlights).toMatchObject([
    {
      text: '',
      note: 'Notiz auf Seite 2',
      page: '3',
      location: '8',
      createdDate: new Date('2024-01-02T00:00:00Z'),
    },
  ]);
});

it('reads German, Chinese and English headers independently in the same file', () => {
  const [book] = readClippings(
    [
      'Book',
      '- Meine Notiz bei Position 12 | Added on 2024-02-29',
      'Memo',
      '==========',
      'Book',
      '- 您在位置10 — 12 的标注 | 添加于 2024年2月29日',
      'Excerpt',
      '==========',
      'Book',
      '- Your Highlight on Location 15 | Added on 2024-03-01',
      'Other',
    ].join('\n')
  );
  expect(book.highlights).toMatchObject([
    {
      text: 'Excerpt',
      note: 'Memo',
      location: '10',
      page: undefined,
      createdDate: new Date('2024-02-29T00:00:00Z'),
    },
    { text: 'Other', location: '15', page: undefined },
  ]);
});

it('retains both page and location in a Chinese header with three fields', () => {
  const [book] = readClippings(
    'Book\n- 您在第 4 – 5 页的标注 | 位置 10-12 | 添加于 2024年3月1日\nText'
  );
  expect(book.highlights).toMatchObject([{ text: 'Text', page: '4', location: '10' }]);
});

describe('My Clippings records', () => {
  const header = '- Your Highlight on page 12-13 | Location 40-45 | Added on 2024-01-01';

  it('joins wrapped titles and imports a final entry without a trailing separator', () => {
    const [book] = readClippings(
      [
        'Butch Cassidy and',
        'the Sundance Kid (William Goldman)',
        header,
        '',
        'Keep ========== here',
      ].join('\r\n')
    );
    expect(book.book).toMatchObject({
      title: 'Butch Cassidy and the Sundance Kid',
      author: 'William Goldman',
    });
    expect(book.highlights).toHaveLength(1);
    expect(book.highlights[0]).toMatchObject({
      text: 'Keep ========== here',
      page: '12',
      location: '40',
    });
  });

  it('keeps both sides of a malformed entry and reports its source line without its text', () => {
    const warn = jest.fn();
    const [book] = readClippings(
      [
        'Book',
        header,
        '',
        'Before',
        '==========',
        '',
        'Private title',
        'Damaged header',
        '',
        header,
        'Private body',
        '==========',
        'Book',
        header,
        'After',
      ].join('\n'),
      warn
    );
    expect(book.highlights.map(({ text }) => text)).toEqual(['Before', 'After']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      'Skipped 1 unreadable My Clippings entry starting at line 7.'
    );
  });

  it('fails with the entry lines when there are no readable records', () => {
    expect(() =>
      readClippings('Private title\n==========\nSecond title\n- Broken metadata')
    ).toThrow('Skipped 2 unreadable My Clippings entries starting at lines 1, 3.');
  });

  it('accepts the reported Chinese page-only bookmark and imports a following page-range highlight', () => {
    const warn = jest.fn();
    const [book] = readClippings(
      [
        '完全失踪手冊',
        '- 您在第 4 页的书签 | 添加于 2015年3月31日星期二 下午2:25:19',
        '==========',
        '完全失踪手冊',
        '- 您在第 5-6 页的标注 | 添加于 2015年3月31日星期二 下午2:25:19',
        'Text',
        '==========',
      ].join('\n'),
      warn
    );
    expect(warn).not.toHaveBeenCalled();
    expect(book.highlights).toHaveLength(1);
    expect(book.highlights[0]).toMatchObject({
      text: 'Text',
      page: '5',
      createdDate: new Date('2015-03-31T14:25:19Z'),
    });
  });
});

it('orders new highlights numerically by location and preserves ties', () => {
  const input = ['100', '20', '2', '20']
    .map((location, i) =>
      [
        'Book',
        '- Your Highlight on Location ' +
          location +
          ' | Added on Monday, January 2, 2023 1:00:00 PM',
        '',
        'Passage ' + String(i),
        '==========',
        '',
      ].join('\n')
    )
    .join('');
  const [book] = readClippings(input);
  expect(book.highlights.map((h) => h.text)).toEqual([
    'Passage 2',
    'Passage 1',
    'Passage 3',
    'Passage 0',
  ]);
});

it('associates an authorless location range with a note inside it', () => {
  const [book] = readClippings(
    [
      'Book',
      '- Your Highlight on Location 10 – 12 | Added on Monday, January 2, 2023 1:00:00 PM',
      '',
      'Excerpt',
      '==========',
      'Book',
      '- Your Note on Location 11 | Added on Monday, January 2, 2023 1:01:00 PM',
      '',
      'Memo',
    ].join('\n')
  );
  expect(book.highlights).toMatchObject([{ text: 'Excerpt', location: '10', note: 'Memo' }]);
  expect(book.highlights[0].page).toBeUndefined();
});
