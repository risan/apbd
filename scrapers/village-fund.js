// Makes the files in `data/village-fund/`: the Dana Desa of each village, from the PDFs of the Ministry of Finance.
// It saves the PDFs in `raw/village-fund/` first, if they are not there, and saves no data when a check fails.
// `node scrapers/village-fund.js ../wilayah-id` needs a copy of https://github.com/risan/wilayah-id for the codes and
// the names of the kecamatan.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { getDocumentProxy } from 'unpdf';
import { parseCsv, toCsv } from '../src/lib/csv.js';
import { download, filesOfIndex } from './village-fund-files.js';
import {
  checkList,
  districtsOf,
  linesOf,
  matchRegister,
  readList2025,
  readList2026,
  repairOffsets,
} from './village-fund-parse.js';

const ROOT = new URL('../', import.meta.url).pathname;
const RAW = `${ROOT}raw/village-fund/`;
const DATA = `${ROOT}data/village-fund/`;
// The villages of the list of 2025 that have another code or name today. Made from the names once, so that a new case
// stops the run.
const KNOWN_2025 = `${ROOT}scrapers/village-codes-2025.csv`;
// PMK 7/2026. The list by village is part I of its annex.
const PMK_2026 = 'https://jdih.kemenkeu.go.id/api/download/78d0134f-e7c2-4071-926e-9c48a0c05bfb/2026pmkeuangan007.pdf';
const PAGES_2026 = [986, 1986];
// The page of DJPK with one list for each province, of October 2024.
const PAGE_2025 = 'https://djpk.kemenkeu.go.id/?p=57440';
const FILES_2025 = /https:\/\/djpk\.kemenkeu\.go\.id\/wp-content\/uploads\/2024\/10\/Provinsi-[A-Za-z-]+\.pdf/g;
async function linesOfPdf(file, first = 1, last) {
  const pdf = await getDocumentProxy(new Uint8Array(repairOffsets(await readFile(file))), { verbosity: 0 });
  const lines = [];

  for (let number = first; number <= (last ?? pdf.numPages); number += 1) {
    const page = await pdf.getPage(number);
    const { items } = await page.getTextContent();

    lines.push(...linesOf(items));
    page.cleanup();
  }

  await pdf.loadingTask.destroy();

  return lines;
}

const [wilayah = `${ROOT}../wilayah-id`] = process.argv.slice(2);
const readCsv = async (file) => parseCsv(await readFile(file, 'utf8'));
const readWilayah = (name) => readCsv(path.join(wilayah, 'data', name));
const villages = await readWilayah('villages.csv');
const register = new Map(villages.map((village) => [village.code, village]));
// DJPK has one list for each province with villages.
const provinces = new Set(villages.filter(({ type }) => type !== 'kelurahan').map(({ code }) => code.slice(0, 2)));

await mkdir(`${RAW}2025`, { recursive: true });
await download(PMK_2026, `${RAW}pmk-7-2026.pdf`);

const lines2025 = [];

for (const url of await filesOfIndex(PAGE_2025, FILES_2025, provinces.size)) {
  const file = `${RAW}2025/${path.basename(url)}`;

  await download(url, file);
  lines2025.push(...(await linesOfPdf(file)));
}

const list2026 = readList2026(await linesOfPdf(`${RAW}pmk-7-2026.pdf`, ...PAGES_2026));
const list2025 = readList2025(lines2025);

list2026.villages = matchRegister(list2026.villages, register);
list2025.villages = matchRegister(list2025.villages, register, await readCsv(KNOWN_2025));
// The lists print a total for each regency, and only the one of 2026 for each province.
checkList(list2025, [5]);
checkList(list2026, [2, 5]);

// Villages of Wilayah ID without an amount, so the pages can say so. Urban wards (kelurahan) never get Dana Desa.
const listed = new Set(list2026.villages.map(({ code }) => code));
const without = villages
  .filter(({ code, type }) => type !== 'kelurahan' && !listed.has(code))
  .map(({ code, name }) => ({ code, name, amount: '' }));
const lists = { 2025: list2025, 2026: { ...list2026, villages: [...list2026.villages, ...without] } };
const byCode = (a, b) => (a.code < b.code ? -1 : 1);

// Read and checked before the first file is written.
const districts = districtsOf(
  Object.values(lists).flatMap((list) => list.villages),
  await readWilayah('districts.csv'),
);

await mkdir(DATA, { recursive: true });

for (const [year, list] of Object.entries(lists)) {
  const rows = list.villages.toSorted(byCode).map(({ code, name, amount, oldCode }) => [code, name, amount, oldCode]);
  const header = ['code', 'name', 'amount', 'old_code'];
  // Only the list of 2025 has villages with an old code.
  const width = rows.some((row) => row[3]) ? 4 : 3;

  await writeFile(
    `${DATA}${year}.csv`,
    toCsv(
      header.slice(0, width),
      rows.map((row) => row.slice(0, width)),
    ),
  );
  console.log(`${year}: ${list.villages.length} villages, Rp${list.parts.villages} by village`);
}

await writeFile(
  `${DATA}totals.csv`,
  toCsv(
    ['year', 'part', 'amount'],
    Object.entries(lists).flatMap(([year, { parts }]) =>
      Object.entries(parts).map(([part, amount]) => [year, part, amount]),
    ),
  ),
);

await writeFile(
  `${DATA}districts.csv`,
  toCsv(
    ['code', 'name'],
    districts.map(({ code, name }) => [code, name]),
  ),
);
console.log(`Without an amount in 2026: ${without.map(({ code, name }) => `${name} (${code})`).join(', ')}`);
console.log(`With a new code since 2025: ${list2025.villages.filter(({ oldCode }) => oldCode).length}`);
