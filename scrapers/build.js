// Makes the files in `data/` from the files that `download.js` saved in `raw/`. It checks every number that it can: the
// parts of each budget against its total, and all budgets together against the national total of the ministry.
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { parseCsv, toCsv } from '../src/lib/csv.js';
import { accountsOf } from '../src/lib/accounts.js';
import { findGaps, readBudget, readFile as readTable, readPage } from './parse.js';

const ROOT = new URL('../', import.meta.url).pathname;
const RAW = `${ROOT}raw/`;
const BUDGETS = `${ROOT}data/budgets/`;
const ALL = '--';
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
// The national total has 14 digits.
const NATIONAL_TOLERANCE = 0.000001;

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
const isRounded = (file) => !existsSync(`${RAW}${file}.xml`);

const readRows = async (file) =>
  isRounded(file) ? readPage(await readRaw(`${file}.html`)) : readTable(await readRaw(`${file}.xml`));

async function readYear(year) {
  const budgets = new Map();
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
      const budget = readBudget(await readRows(source), year);

      // A regency of the new provinces of Papua can be in the lists of two provinces.
      if (budgets.get(code)?.size && budget.size) {
        throw new Error(`${year}: two budgets of ${name}`);
      }

      if (!budgets.get(code)?.size) {
        budgets.set(code, budget);
      }

      const gaps = findGaps(budget, year, isRounded(source) ? ROUNDING * 10 : undefined);

      if (gaps.length) {
        throw new Error(`${year}: ${name} does not add up: ${JSON.stringify(gaps)}`);
      }
    }
  }

  return budgets;
}

function compareWithNational(budgets, national, year) {
  const differences = [];

  for (const { id } of accountsOf(year)) {
    for (const field of ['plan', 'actual']) {
      const ours = [...budgets.values()].reduce((sum, budget) => sum + (budget.get(id)?.[field] ?? 0), 0);
      const theirs = national.get(id)?.[field] ?? 0;

      if (Math.abs(ours - theirs) > Math.max(ROUNDING * budgets.size, Math.abs(theirs) * NATIONAL_TOLERANCE)) {
        differences.push(`${id}.${field}: ours ${ours}, theirs ${theirs}, ${((ours / theirs - 1) * 100).toFixed(2)}%`);
      }
    }
  }

  return differences;
}

await mkdir(BUDGETS, { recursive: true });

const years = (await readdir(RAW)).filter((name) => /^\d{4}$/.test(name)).sort();
const asked = process.argv.slice(2);

for (const year of years.filter((name) => !asked.length || asked.includes(name))) {
  const budgets = await readYear(year);
  const differences = compareWithNational(budgets, readBudget(await readRows(`${year}/${ALL}.${ALL}`), year), year);
  const rows = [...budgets]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .flatMap(([code, budget]) => [...budget].map(([account, { plan, actual }]) => [code, account, plan, actual]));

  // The ministry opens a new year before the regions send their budgets.
  if (!rows.length) {
    console.log(`${year}: no budgets yet`);
    continue;
  }

  const saved = existsSync(`${BUDGETS}${year}.csv`) ? parseCsv(await readFile(`${BUDGETS}${year}.csv`, 'utf8')) : [];
  const lost = new Set(saved.map(({ code }) => code).filter((code) => !budgets.get(code)?.size));

  // A budget that was there before never disappears, so then the portal has a problem.
  if (lost.size) {
    throw new Error(`${year}: no budget any more for ${[...lost].join(', ')}`);
  }

  const without = regions.filter(({ code }) => !budgets.get(code)?.size);

  await writeFile(`${BUDGETS}${year}.csv`, toCsv(['code', 'account', 'plan', 'actual'], rows));
  console.log(
    `${year}: ${regions.length - without.length} budgets, none of ${without.map(({ name }) => name).join(', ')}`,
  );

  for (const difference of differences) {
    console.log(`  ${difference}`);
  }
}

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());

await writeFile(`${ROOT}data/updated.json`, `${JSON.stringify({ date: today })}\n`);
