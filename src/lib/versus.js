// The numbers of two regions side by side. Runs both at build time and in the browser. `file` is the JSON file of a region.
import { INCOME, partsOf, SPENDING } from './budget.js';
import { FIRST_YEAR_PER_PERSON } from './measures.js';

// A smaller difference is 0% in the text.
const SMALLEST = 0.005;

// A year with a budget that looks right has its totals, and any other one has not.
export const hasNumbers = (file, year) => file.years[year]?.spending !== undefined;

// The years that can be compared, newest first.
export const commonYears = (files) =>
  Object.keys(files[0].years)
    .filter((year) => files.every((file) => hasNumbers(file, year)))
    .sort((a, b) => b - a);

// The newest year with final numbers, or else the newest one.
export const bestYear = (files) => {
  const years = commonYears(files);

  return years.find((year) => files[0].years[year].numbers === 'actual') ?? years[0];
};

export function numbersOf(file, year) {
  const { numbers, lines, income, spending } = file.years[year];
  const budget = new Map(Object.entries(lines));

  return {
    people: file.population,
    // We know the population of one year only.
    perPerson:
      year >= FIRST_YEAR_PER_PERSON ? { income: income / file.population, spending: spending / file.population } : null,
    income,
    spending,
    parts: [...partsOf(budget, 'income', INCOME, numbers), ...partsOf(budget, 'spending', SPENDING, numbers)],
  };
}

// `more`, `less` or `same`: how the second amount compares with the first, and how much in between.
export function compare(from, to) {
  const difference = to / from - 1;
  const share = Math.abs(difference);

  if (share < SMALLEST) {
    return { word: 'same', share };
  }

  return { word: difference > 0 ? 'more' : 'less', share };
}
