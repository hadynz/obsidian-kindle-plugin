import { polish } from './polish';

it('reads dates with a weekday or a year suffix', () => {
  expect(polish.notebookDate('czwartek, 29 lutego 2024')).toEqual(new Date(2024, 1, 29));
  expect(polish.notebookDate('5 października 2025 r.')).toEqual(new Date(2025, 9, 5));
});

it('rejects a leap day in a non-leap year', () => {
  expect(polish.notebookDate('29 lutego 2023').getTime()).toBeNaN();
});
