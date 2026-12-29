// Makes the files in `data/` from the files that `download.js` saved in `raw/`. It checks every number that it can: the
// parts of each budget against its total, and all budgets together against the national total of the ministry.
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { parseCsv, toCsv } from '../src/lib/csv.js';
import { compareWithNational, findGaps, lostFrom, readBudget, readFile as readTable, readPage } from './parse.js';
import { ALL, isAllowedPage } from './portal.js';

const ROOT = new URL('../', import.meta.url).pathname;
const RAW = `${ROOT}raw/`;
const BUDGETS = `${ROOT}data/budgets/`;
const PROVINCE = '00';
// The names of the ministry that differ from the official ones, or were official in the past.
const NAMES_THERE = {
  'Kab. Mamuju Utara': '76.01',
  'Provinsi Bangka Belitung': '19',
  'Kab. Toba Samosir': '12.12',
  'Kota Padang Sidempuan': '12.77',
  'Kab. OKU Timur': '16.08',
  'Kab. OKU Selatan': '16.09',
  'Kab. Pontianak': '61.02',
  'Kab. Sangihe': '71.03',
  'Kab. Pangkajene Kepulauan': '73.10',
  'Kab. Maluku Tenggara Barat': '81.03',
};
// Half a rupiah in each of 546 budgets, and some more.
const NATIONAL_TOLERANCE = 1000;

const regions = parseCsv(await readFile(`${ROOT}data/regions.csv`, 'utf8'));
const plain = (name) =>
  name
    .toLowerCase()
    .replace(/^(provinsi|prov\.?) /, '')
    .replace(/^kabupaten /, 'kab')
    .replaceAll(/[^a-z]/g, '');
const codes = new Map(regions.map(({ code, name }) => [plain(name), code]));

for (const [name, code] of Object.entries(NAMES_THERE)) {
  codes.set(plain(name), code);
}

const readRaw = (file) => readFile(RAW + file, 'utf8');

// The page of a budget, for the few that the portal cannot make a file of, has numbers rounded to 10 million rupiah.
const ROUNDING = 5_000_000;

async function readYear(year) {
  const budgets = new Map();
  let rounded = 0;
  const files = (await readdir(RAW + year)).filter((file) => /^\d\d\.json$/.test(file));

  for (const file of files) {
    const province = file.slice(0, 2);
    const names = JSON.parse(await readRaw(`${year}/${file}`));

    for (const [region, name] of Object.entries(names)) {
      if (region === ALL) {
        continue;
      }

      const code = codes.get(plain(name));

      if (!code || (region === PROVINCE) !== !code.includes('.')) {
        throw new Error(`${year}: unknown region ${province}.${region} ${name}`);
      }

      const source = `${year}/${province}.${region}`;
      const isPage = !existsSync(`${RAW}${source}.xml`);
      const text = await readRaw(`${source}.${isPage ? 'html' : 'xml'}`);

      if (isPage && !isAllowedPage(text, province, year)) {
        throw new Error(`${source}.html: a page must not replace the file of this budget`);
      }

      const rows = isPage ? readPage(text) : readTable(text);
      const budget = readBudget(rows, year);

      // A regency of the new provinces of Papua can be in the lists of two provinces.
      if (budgets.get(code)?.size && budget.size) {
        throw new Error(`${year}: two budgets of ${name}`);
      }

      if (!budgets.get(code)?.size) {
        budgets.set(code, budget);
      }

      rounded += isPage && budget.size ? 1 : 0;

      const gaps = findGaps(budget, year, isPage ? ROUNDING * 10 : undefined);

      if (gaps.length) {
        throw new Error(`${year}: ${name} does not add up: ${JSON.stringify(gaps)}`);
      }
    }
  }

  // A year that the ministry has not opened yet has no provinces and no national file. `lostFrom` stops one that was open before.
  const isOpen = Object.keys(JSON.parse(await readRaw(`${year}/provinces.json`))).length > 0;
  const national = isOpen ? readBudget(readTable(await readRaw(`${year}/${ALL}.${ALL}.xml`)), year) : new Map();
  const differences = compareWithNational(
    [...budgets.values()],
    national,
    year,
    NATIONAL_TOLERANCE + ROUNDING * rounded,
  );

  if (differences.length) {
    const empty = regions.filter(({ code }) => budgets.get(code)?.size === 0).map(({ name }) => name);

    throw new Error(
      `${year}: not the national total:\n  ${differences.join('\n  ')}\nNo budget, maybe by mistake: ${empty.join(', ')}`,
    );
  }

  // A budget that was there before never disappears, so then the portal has a problem.
  const file = `${BUDGETS}${year}.csv`;
  const lost = lostFrom(existsSync(file) ? parseCsv(await readFile(file, 'utf8')) : [], budgets);

  if (lost.length) {
    throw new Error(`${year}: no budget any more for ${lost.join(', ')}`);
  }

  return budgets;
}

const years = (await readdir(RAW)).filter((name) => /^\d{4}$/.test(name)).sort();
const asked = process.argv.slice(2);
const checked = [];

// Nothing is saved before all years are right.
for (const year of years.filter((name) => !asked.length || asked.includes(name))) {
  checked.push([year, await readYear(year)]);
}

await mkdir(BUDGETS, { recursive: true });

for (const [year, budgets] of checked) {
  const rows = [...budgets]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .flatMap(([code, budget]) => [...budget].map(([account, { plan, actual }]) => [code, account, plan, actual]));

  // The ministry opens a new year before the regions send their budgets.
  if (!rows.length) {
    console.log(`${year}: no budgets yet`);
    continue;
  }

  const without = regions.filter(({ code }) => !budgets.get(code)?.size).map(({ name }) => name);

  await writeFile(`${BUDGETS}${year}.csv`, toCsv(['code', 'account', 'plan', 'actual'], rows));
  console.log(`${year}: ${regions.length - without.length} budgets, none of: ${without.join(', ') || '-'}`);
}

const dayInJakarta = (time) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(time);
// The numbers are as old as the download of this year and the one before, the only ones that still change.
const thisYear = Number(dayInJakarta(Date.now()).slice(0, 4));
const recent = [thisYear - 1, thisYear].map(String);

if (recent.every((year) => checked.some(([name]) => name === year))) {
  const times = await Promise.all(recent.map(async (year) => (await stat(`${RAW}${year}/provinces.json`)).mtime));
  const date = dayInJakarta(Math.min(...times));

  await writeFile(`${ROOT}data/updated.json`, `${JSON.stringify({ date })}\n`);
}
