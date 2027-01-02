import { french } from './french';

it('reads an accented month after the weekday', () => {
  expect(french.notebookDate('mardi août 30, 2022')).toEqual(new Date(2022, 7, 30));
});
