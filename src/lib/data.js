// The regions and their budgets, at build time.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { summarize } from './budget.js';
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

// The last year with final numbers: what the regions really received and spent. A newer year has its plan. The regions
// report December late, so a year counts from April of the next one.
const FINAL_MONTH = '04';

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

// Every region pays staff and also buys other things: the lowest share is 2%, in a new province. So a report with almost
// no staff pay is not complete, as of Ogan Komering Ulu in 2015, and neither is one with only staff pay, as of Sikka in
// 2014.
const LOWEST_STAFF_SHARE = 0.01;
const HIGHEST_STAFF_SHARE = 0.95;

// Null when the ministry has no budget, or an incomplete one. So a summary always has all its shares.
export function summaryOf(code, year) {
  const summary = summaries.get(year).get(code);

  const isComplete =
    summary?.staffShare > LOWEST_STAFF_SHARE && summary.staffShare < HIGHEST_STAFF_SHARE && summary.income > 0;

  return isComplete ? summary : null;
}

// The newest year with final numbers of a region.
export const newestYearOf = (code) =>
  years.findLast((year) => year <= LAST_FULL_YEAR && summaryOf(code, year)) ?? LAST_FULL_YEAR;

// Provinces have other tasks than cities and regencies, so each is compared only with its own kind.
export const isProvince = ({ type }) => type === 'provinsi';
export const peersOf = (region) => regions.filter((other) => isProvince(other) === isProvince(region));
