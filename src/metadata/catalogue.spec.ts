import { Catalogue } from './catalogue';

jest.mock('~/scraper', () => ({}));

const book = { title: 'Example', author: 'Example Writer' };
const both = { apple: true, amazon: true };

it('reuses a template lookup and fills missing fields in provider order', async () => {
  const apple = jest.fn().mockResolvedValue({ publicationYear: 2011, genres: ['History'] });
  const amazon = jest.fn().mockResolvedValue({ publicationYear: 2012, pages: '239' });
  const catalog = new Catalogue([
    { id: 'apple', interval: 0, find: apple },
    { id: 'amazon', interval: 0, find: amazon },
  ]);
  await catalog.lookup(book, 'global', { apple: true, amazon: false }, () => true, true);
  expect(amazon).not.toHaveBeenCalled();
  expect(await catalog.lookup(book, 'global', both, () => true)).toEqual({
    failed: false,
    value: { publicationYear: 2011, pages: '239', genres: ['History'] },
  });
  expect(apple).toHaveBeenCalledTimes(1);
  await catalog.lookup(book, 'global', both, () => true);
  expect(apple).toHaveBeenCalledTimes(2);
});

it('retains partial successes and spaces requests even across imports', async () => {
  jest.useFakeTimers('modern');
  try {
    const find = jest.fn().mockRejectedValue(new Error('offline'));
    const catalog = new Catalogue([
      { id: 'apple', interval: 3000, find },
      { id: 'amazon', interval: 0, find: () => Promise.resolve({ publisher: 'Press' }) },
    ]);
    expect(await catalog.lookup(book, 'global', both, () => true)).toEqual({
      failed: true,
      value: { publisher: 'Press' },
    });
    let enabled = true;
    const next = catalog.lookup(book, 'global', both, () => enabled);
    jest.advanceTimersByTime(2999);
    expect(find).toHaveBeenCalledTimes(1);
    enabled = false;
    jest.advanceTimersByTime(1);
    await next;
    expect(find).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});
