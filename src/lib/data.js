// The regions and their budgets, at build time.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { summarize } from './budget.js';
import { balanceGapOf, isPreliminary, problemOf } from './checks.js';
import { parseCsv } from './csv.js';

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

// The last year with final numbers: what the regions really received and spent. A newer year has its plan. The reports are
// audited until June, and the councils approve them until September.
const FINAL_MONTH = '10';

export const lastFullYear = (date) => years.findLast((year) => date >= `${year + 1}-${FINAL_MONTH}`);
export const LAST_FULL_YEAR = lastFullYear(DATE);
export const fieldOf = (year) => (year <= LAST_FULL_YEAR ? 'actual' : 'plan');

export const budgetOf = (code, year) => budgets.get(year).get(code) ?? null;

const summaries = new Map(
  years.map((year) => [
    year,
    new Map([...budgets.get(year)].map(([code, budget]) => [code, summarize(budget, fieldOf(year))])),
  ]),
);

const problems = new Map();
const preliminary = new Set();

for (const year of years.filter((item) => item <= LAST_FULL_YEAR)) {
  const next = budgets.get(year + 1);
  const around = [year - 2, year - 1, year + 1, year + 2].filter((item) => budgets.has(item) && item <= LAST_FULL_YEAR);
  const gaps = [];

  for (const [code, budget] of budgets.get(year)) {
    const others = around.map((item) => budgets.get(item).get(code)).filter(Boolean);

    problems.set(`${code} ${year}`, problemOf(budget, next?.get(code), others));
    gaps.push(balanceGapOf(budget, next?.get(code)));
  }

  if (isPreliminary(gaps)) {
    preliminary.add(year);
  }
}

export const isPreliminaryYear = (year) => preliminary.has(year);

// The reports that cannot be right. Their numbers are only in the CSV files, and in the lines of a region.
export const doubtful = [...problems]
  .filter(([, problem]) => problem)
  .map(([key, problem]) => {
    const [code, year] = key.split(' ');

    return { code, year: Number(year), problem };
  });
export const checkedReports = problems.size;

// Null when the ministry has no budget, or one that cannot be right. So a summary always has all its shares.
export function summaryOf(code, year) {
  const summary = summaries.get(year).get(code);
  const isComplete = summary?.staffShare > 0 && summary.capitalShare > 0 && summary.income > 0;

  return isComplete && !problems.get(`${code} ${year}`) ? summary : null;
}

// The newest year with final numbers of a region.
export const newestYearOf = (code) =>
  years.findLast((year) => year <= LAST_FULL_YEAR && summaryOf(code, year)) ?? LAST_FULL_YEAR;

// Provinces have other tasks than cities and regencies, so each is compared only with its own kind.
export const isProvince = ({ type }) => type === 'provinsi';
export const peersOf = (region) => regions.filter((other) => isProvince(other) === isProvince(region));
