// Saves the budget (APBD) files of the Ministry of Finance (DJPK) in `raw/`, one for each region and year. A file that is
// there already is not asked for again, so a run that stopped can go on:
// delete `raw/2026` to ask again for 2026. `node scrapers/download.js 2025 2026` asks only for these years.
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';

const PORTAL = 'https://djpk.kemenkeu.go.id/portal/';
const RAW = new URL('../raw/', import.meta.url).pathname;
const FIRST_YEAR = 2011;
// The site is small and slow, so be careful with it.
const WORKERS = 2;
const ATTEMPTS = 5;
// The portal cannot make the file of a region that moved to a new province of Papua, for the years before.
const BROKEN_ATTEMPTS = 2;
const TIMEOUT = 30_000;
const ALL = '--';

const asked = process.argv.slice(2);
const years = asked.length
  ? asked
  : Array.from({ length: new Date().getFullYear() - FIRST_YEAR + 1 }, (_, index) => String(FIRST_YEAR + index));

const sleep = (time) => new Promise((resolve) => setTimeout(resolve, time));

async function request(path, isGood) {
  for (let attempt = 1; ; attempt += 1) {
    let status = 0;

    try {
      const response = await fetch(PORTAL + path, { signal: AbortSignal.timeout(TIMEOUT) });
      const text = await response.text();

      status = response.status;

      if (!response.ok || !isGood(text)) {
        throw new Error(`${response.status}, ${text.length} characters`);
      }

      return text;
    } catch (error) {
      if (attempt === (status === 500 ? BROKEN_ATTEMPTS : ATTEMPTS)) {
        throw new Error(`${path}: ${error.message}`, { cause: error });
      }

      await sleep(2000 * 2 ** attempt);
    }
  }
}

async function save(path, file, isGood) {
  if (existsSync(RAW + file)) {
    return readFile(RAW + file, 'utf8');
  }

  const text = await request(path, isGood);

  // A run that stops here must not leave half a file.
  await writeFile(`${RAW}${file}.tmp`, text);
  await rename(`${RAW}${file}.tmp`, RAW + file);

  return text;
}

async function runAll(jobs) {
  const queue = jobs.values();
  let done = 0;

  await Promise.all(
    Array.from({ length: WORKERS }, async () => {
      for (const job of queue) {
        await job();
        done += 1;

        if (done % 250 === 0) {
          console.log(`${new Date().toISOString()} ${done} of ${jobs.length}`);
        }
      }
    }),
  );
}

// A year without budgets has an empty list, `[]`.
const isList = (text) => /^[{[]/.test(text);
const isWorkbook = (text) => text.trimEnd().endsWith('</Workbook>');
const isPage = (text) => text.includes('Keterangan:') && text.trimEnd().endsWith('</html>');
const codesOf = (list) => Object.keys(JSON.parse(list)).filter((code) => code !== ALL);

const budgets = [];
const lists = [];

for (const year of years) {
  await mkdir(`${RAW}${year}`, { recursive: true });

  const provinces = codesOf(await save(`provinsi/${year}`, `${year}/provinces.json`, isList));
  const budget = (province, region) => async () => {
    const query = `periode=12&tahun=${year}&provinsi=${province}&pemda=${region}`;
    const file = `${year}/${province}.${region}`;

    if (existsSync(`${RAW}${file}.html`)) {
      return;
    }

    try {
      await save(`csv_apbd?type=apbd&${query}`, `${file}.xml`, isWorkbook);
    } catch (error) {
      // The page of the same budget works, with rounded numbers.
      console.log(error.message);
      await save(`data/apbd?${query}`, `${file}.html`, isPage);
    }
  };

  budgets.push(budget(ALL, ALL));

  for (const province of provinces) {
    lists.push(async () => {
      const regions = codesOf(await save(`pemda/${province}/${year}`, `${year}/${province}.json`, isList));

      budgets.push(...regions.map((region) => budget(province, region)));
    });
  }
}

await runAll(lists);
await runAll(budgets);
console.log(`Done: ${budgets.length} budgets of ${years.length} years.`);
