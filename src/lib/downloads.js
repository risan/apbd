import { readFileSync } from 'node:fs';
import path from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { accountsOf } from './accounts.js';
import { toCsv } from './csv.js';
import { budgetOf, DATA_DIR, doubtful, fieldOf, regions, years } from './data.js';

const dataFile = (file) => readFileSync(path.join(DATA_DIR, file), 'utf8');

export const FILES = ['regions', 'accounts', 'doubtful', ...years.map(String)];

// The name of each line at the ministry, and the line that includes it, in each year.
const accountsCsv = () =>
  toCsv(
    ['year', 'account', 'parent', 'name'],
    years.flatMap((year) => accountsOf(year).map(({ id, parent, name }) => [year, id, parent, name])),
  );

// The reports that the site does not show, with the reason.
const doubtfulCsv = () =>
  toCsv(
    ['code', 'name', 'year', 'numbers', 'reason', 'income', 'spending'],
    doubtful.map(({ code, year, problem }) => {
      const budget = budgetOf(code, year);

      return [
        code,
        regions.find((region) => region.code === code).name,
        year,
        fieldOf(year),
        problem,
        budget.get('income')[fieldOf(year)],
        budget.get('spending')[fieldOf(year)],
      ];
    }),
  );

export function csvOf(name) {
  if (name === 'accounts') {
    return accountsCsv();
  }

  if (name === 'doubtful') {
    return doubtfulCsv();
  }

  return dataFile(name === 'regions' ? 'regions.csv' : `budgets/${name}.csv`);
}

let zip;

export function allZip() {
  zip ??= zipSync(
    Object.fromEntries(
      [...FILES.map((name) => [`${name}.csv`, csvOf(name)]), ['README.md', readFileSync('README.md', 'utf8')]].map(
        ([name, text]) => [`apbd/${name}`, strToU8(text)],
      ),
    ),
    { level: 6 },
  );

  return zip;
}
