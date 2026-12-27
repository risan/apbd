import { readFileSync } from 'node:fs';
import path from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { accountsOf } from './accounts.js';
import { toCsv } from './csv.js';
import { DATA_DIR, years } from './data.js';

const dataFile = (file) => readFileSync(path.join(DATA_DIR, file), 'utf8');

export const FILES = ['regions', 'accounts', ...years.map(String)];

// The name of each line at the ministry, and the line that includes it, in each year.
const accountsCsv = () =>
  toCsv(
    ['year', 'account', 'parent', 'name'],
    years.flatMap((year) => accountsOf(year).map(({ id, parent, name }) => [year, id, parent, name])),
  );

export function csvOf(name) {
  if (name === 'accounts') {
    return accountsCsv();
  }

  return dataFile(name === 'regions' ? 'regions.csv' : `budgets/${name}.csv`);
}

let zip;

export function allZip() {
  zip ??= zipSync(
    Object.fromEntries(
      [...FILES.map((name) => [`${name}.csv`, csvOf(name)]), ['README.md', readFileSync('README.md', 'utf8')]].map(
        ([name, text]) => [`uang-daerah/${name}`, strToU8(text)],
      ),
    ),
    { level: 6 },
  );

  return zip;
}
