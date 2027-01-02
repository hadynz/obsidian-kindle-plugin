import { japanese } from './japanese';

it.each(['2021年11月5日 金曜日', '2021年11月5日金曜日', '2021年11月5日', '2021年11月05日'])(
  'reads the notebook date %s',
  (input) => expect(japanese.notebookDate(input)).toEqual(new Date(2021, 10, 5))
);

it('rejects a leap day in a non-leap year', () => {
  expect(japanese.notebookDate('2023年2月29日').getTime()).toBeNaN();
});
