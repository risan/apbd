// The regions and their budgets, at build time.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { INCOME, medianOf, partsOf, SPENDING, summarize } from './budget.js';
import { balanceGapOf, isPreliminary, problemOfPlan, problemsOfActual } from './checks.js';
import { parseCsv } from './csv.js';
import { hdiFrom, hdiYearOf } from './hdi.js';

export const DATA_DIR = path.resolve('data');
const read = (file) => parseCsv(readFileSync(path.join(DATA_DIR, file), 'utf8'));

const slugOf = (name) => name.toLowerCase().replaceAll(/[^a-z]+/g, '-');
const rows = read('regions.csv');
const provinceNames = new Map(rows.filter(({ type }) => type === 'provinsi').map(({ code, name }) => [code, name]));

export const regions = rows.map(({ code, name, type, province_code: provinceCode, population }) => ({
  code,
  name,
  type,
  slug: slugOf(name),
  provinceCode,
  province: provinceNames.get(provinceCode),
  population: Number(population),
}));

export const { date: DATE } = JSON.parse(readFileSync(path.join(DATA_DIR, 'updated.json'), 'utf8'));

export const years = readdirSync(path.join(DATA_DIR, 'budgets'))
  .map((file) => Number(file.slice(0, 4)))
  .sort((a, b) => a - b);

const budgets = new Map(
  years.map((year) => {
    const ofYear = new Map();

    for (const { code, account, plan, actual } of read(`budgets/${year}.csv`)) {
      if (!ofYear.has(code)) {
        ofYear.set(code, new Map());
      }

      ofYear.get(code).set(account, { plan: Number(plan), actual: Number(actual) });
    }

    return [year, ofYear];
  }),
);

// The last year with final numbers: what the regions really received and spent. A newer year has its plan. By
// law, the reports are audited and the councils have approved them before this month.
const FINAL_MONTH = '10';

export const lastFullYear = (date) => years.findLast((year) => date >= `${year + 1}-${FINAL_MONTH}`);
export const LAST_FULL_YEAR = lastFullYear(DATE);
export const fieldOf = (year) => (year <= LAST_FULL_YEAR ? 'actual' : 'plan');

export const hdi = hdiFrom(readFileSync(path.join(DATA_DIR, 'hdi.csv'), 'utf8'));
// The year of the page that compares the spending with the index.
export const HDI_YEAR = hdiYearOf(
  hdi,
  LAST_FULL_YEAR,
  regions.map(({ code }) => code),
);

export const budgetOf = (code, year) => budgets.get(year).get(code) ?? null;

const summaries = new Map(
  years.map((year) => [
    year,
    new Map([...budgets.get(year)].map(([code, budget]) => [code, summarize(budget, fieldOf(year))])),
  ]),
);

const finalYears = years.filter((year) => year <= LAST_FULL_YEAR);
// Of each plan and of each report of a final year: why it looks wrong, or null.
const checks = regions.flatMap(({ code }) => {
  const ofRegion = new Map(years.filter((year) => budgetOf(code, year)).map((year) => [year, budgetOf(code, year)]));

  return [
    ...[...ofRegion].map(([year, budget]) => ({ code, year, numbers: 'plan', problem: problemOfPlan(budget) })),
    ...[...problemsOfActual(ofRegion, finalYears)].map(([year, problem]) => ({
      code,
      year,
      numbers: 'actual',
      problem,
    })),
  ];
});
const problems = new Map(checks.map(({ code, year, numbers, problem }) => [`${code} ${year} ${numbers}`, problem]));

export const problemOf = (code, year, numbers = fieldOf(year)) => problems.get(`${code} ${year} ${numbers}`) ?? null;

const gapsOf = (year) =>
  [...budgets.get(year)].map(([code, budget]) => balanceGapOf(budget, budgets.get(year + 1)?.get(code)));
const preliminary = new Set(finalYears.filter((year) => isPreliminary(gapsOf(year))));

// The reports of the last year whose balance cannot be checked, because the next one does not have its start yet.
export const uncheckedBalances = gapsOf(LAST_FULL_YEAR).filter((gap) => gap === null).length;
export const isPreliminaryYear = (year) => preliminary.has(year);

// The reports and plans that look wrong. Their numbers are only in the CSV files, and in the lines of a region.
export const doubtful = checks.filter(({ problem }) => problem).sort((a, b) => a.year - b.year);
export const checkedReports = checks.length;

// Null when the ministry has no budget, or one that looks wrong. So a summary always has all its shares.
export function summaryOf(code, year) {
  const summary = summaries.get(year).get(code);
  const isComplete = summary?.staffShare > 0 && summary.capitalShare > 0 && summary.income > 0;

  return isComplete && !problemOf(code, year) ? summary : null;
}

// The newest year with final numbers of a region that look right, if there is one.
export const newestYearOf = (code) => finalYears.findLast((year) => summaryOf(code, year));

// Provinces have other tasks than cities and regencies, so each is compared only with its own kind.
export const isProvince = ({ type }) => type === 'provinsi';
export const peersOf = (region) => regions.filter((other) => isProvince(other) === isProvince(region));

// What is usual for provinces, or for cities and regencies: the median of each part, and of the amounts per person.
export function typicalOf(level, year) {
  const field = fieldOf(year);
  const known = regions.filter(
    (region) => isProvince(region) === (level === 'provinsi') && summaryOf(region.code, year),
  );
  // A new year can start with the budgets of one level only.
  if (!known.length) {
    return null;
  }

  const all = known.map(({ code, population }) => {
    const budget = budgetOf(code, year);
    const { income, spending } = summaryOf(code, year);

    return {
      income: income / population,
      spending: spending / population,
      parts: [...partsOf(budget, 'income', INCOME, field), ...partsOf(budget, 'spending', SPENDING, field)],
    };
  });

  return {
    income: medianOf(all.map(({ income }) => income)),
    spending: medianOf(all.map(({ spending }) => spending)),
    parts: Object.fromEntries(
      all[0].parts.map(({ id }, index) => [id, medianOf(all.map(({ parts }) => parts[index].share))]),
    ),
  };
}
