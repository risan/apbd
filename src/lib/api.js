// The JSON files, at build time. The map uses the file of a year too.
import { FIRST_YEAR_PER_PERSON } from './measures.js';
import { budgetOf, DATE, fieldOf, regions, summaryOf, years } from './data.js';

const round = (value) => (value === null ? null : Number(value.toFixed(4)));

function numbersOf(region, year) {
  const summary = summaryOf(region.code, year);

  return (
    summary && {
      income: summary.income,
      spending: summary.spending,
      staff_share: round(summary.staffShare),
      own_share: round(summary.ownShare),
      capital_share: round(summary.capitalShare),
      spending_per_person: year >= FIRST_YEAR_PER_PERSON ? Math.round(summary.spending / region.population) : null,
    }
  );
}

export const yearJson = (year) => ({
  year,
  numbers: fieldOf(year),
  updated: DATE,
  regions: Object.fromEntries(regions.map((region) => [region.code, numbersOf(region, year)])),
});

export const regionJson = (region) => ({
  code: region.code,
  name: region.name,
  type: region.type,
  province: region.province,
  population: region.population,
  updated: DATE,
  years: Object.fromEntries(
    years.map((year) => {
      const budget = budgetOf(region.code, year);

      return [
        year,
        budget && { numbers: fieldOf(year), ...numbersOf(region, year), lines: Object.fromEntries(budget) },
      ];
    }),
  ),
});
