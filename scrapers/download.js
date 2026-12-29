// Saves the budget (APBD) files of the Ministry of Finance (DJPK) in `raw/`, one for each region and year. A file that is
// there already is not asked for again, so a run that stopped can go on: delete `raw/2026` to get 2026 again.
// `node scrapers/download.js 2025 2026` asks only for these years.
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { ALL, isAllowedPage, isList, request, requestBudget } from './portal.js';

const RAW = new URL('../raw/', import.meta.url).pathname;
const FIRST_YEAR = 2011;
// The site is small and slow, so be careful with it.
const WORKERS = 2;

const asked = process.argv.slice(2);
const years = asked.length
  ? asked
  : Array.from({ length: new Date().getFullYear() - FIRST_YEAR + 1 }, (_, index) => String(FIRST_YEAR + index));

// A run that stops here must not leave half a file.
async function save(file, text) {
  await writeFile(`${RAW}${file}.tmp`, text);
  await rename(`${RAW}${file}.tmp`, RAW + file);
}

async function codesOf(path, file) {
  if (!existsSync(RAW + file) || !isList(await readFile(RAW + file, 'utf8'))) {
    await save(file, await request(path, isList));
  }

  return Object.keys(JSON.parse(await readFile(RAW + file, 'utf8'))).filter((code) => code !== ALL);
}

async function saveBudget(year, province, region) {
  const file = `${year}/${province}.${region}`;

  const page = `${RAW}${file}.html`;

  if (
    existsSync(`${RAW}${file}.xml`) ||
    (existsSync(page) && isAllowedPage(await readFile(page, 'utf8'), province, year))
  ) {
    return;
  }

  const { type, text } = await requestBudget(year, province, region);

  await save(`${file}.${type}`, text);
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

const budgets = [];
const lists = [];

for (const year of years) {
  await mkdir(`${RAW}${year}`, { recursive: true });

  const provinces = await codesOf(`provinsi/${year}`, `${year}/provinces.json`);

  // The portal has no national file for a year that the ministry has not opened yet.
  if (provinces.length) {
    budgets.push(() => saveBudget(year, ALL, ALL));
  }

  for (const province of provinces) {
    lists.push(async () => {
      const regions = await codesOf(`pemda/${province}/${year}`, `${year}/${province}.json`);

      budgets.push(...regions.map((region) => () => saveBudget(year, province, region)));
    });
  }
}

await runAll(lists);
await runAll(budgets);
console.log(`Done: ${budgets.length} budgets of ${years.length} years.`);
