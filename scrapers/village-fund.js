// Makes the files in `data/village-fund/`: the Dana Desa of each village, from the PDFs of the Ministry of Finance.
// It saves the PDFs in `raw/village-fund/` first, if they are not there, and saves no data when a check fails.
// `node scrapers/village-fund.js ../wilayah-id` needs a copy of https://github.com/risan/wilayah-id for the codes and
// the names of the kecamatan.
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { getDocumentProxy } from 'unpdf';
import { parseCsv, toCsv } from '../src/lib/csv.js';
import { checkList, linesOf, readList2025, readList2026, recode, repairOffsets } from './village-fund-parse.js';

const ROOT = new URL('../', import.meta.url).pathname;
const RAW = `${ROOT}raw/village-fund/`;
const DATA = `${ROOT}data/village-fund/`;
// PMK 7/2026. The list by village is part I of its annex.
const PMK_2026 = 'https://jdih.kemenkeu.go.id/api/download/78d0134f-e7c2-4071-926e-9c48a0c05bfb/2026pmkeuangan007.pdf';
const PAGES_2026 = [986, 1986];
// The page of DJPK with one list for each province, of October 2024.
const PAGE_2025 = 'https://djpk.kemenkeu.go.id/?p=57440';
const FILES_2025 = /https:\/\/djpk\.kemenkeu\.go\.id\/wp-content\/uploads\/2024\/10\/Provinsi-[A-Za-z-]+\.pdf/g;
// Villages with a new code in 2026 that the two lists spell differently.
const RENAMED = {
  // Jetetkun, Tomor, Mbokitta, and four villages of Kwawor (Kwamor).
  '93.02.03.2004': '93.02.17.2006',
  '93.04.08.2007': '93.04.10.2001',
  '72.06.07.2021': '72.06.20.2006',
  '81.05.02.2046': '81.05.16.2002',
  '81.05.02.2047': '81.05.16.2003',
  '81.05.02.2048': '81.05.16.2004',
  '81.05.02.2049': '81.05.16.2005',
};

async function download(url, file) {
  if (existsSync(file)) {
    return;
  }

  const response = await fetch(url, { signal: AbortSignal.timeout(300_000) });

  if (!response.ok) {
    throw new Error(`${response.status} for ${url}`);
  }

  // A run that stops here must not leave half a file.
  await writeFile(`${file}.tmp`, Buffer.from(await response.arrayBuffer()));
  await rename(`${file}.tmp`, file);
}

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
const readWilayah = async (name) => parseCsv(await readFile(path.join(wilayah, 'data', name), 'utf8'));
const villages = await readWilayah('villages.csv');
const known = new Set(villages.map(({ code }) => code));

await mkdir(`${RAW}2025`, { recursive: true });
await download(PMK_2026, `${RAW}pmk-7-2026.pdf`);

const page = await (await fetch(PAGE_2025, { signal: AbortSignal.timeout(60_000) })).text();

for (const url of new Set(page.match(FILES_2025))) {
  await download(url, `${RAW}2025/${path.basename(url)}`);
}

const lines2025 = [];

for (const file of (await readdir(`${RAW}2025`)).filter((name) => name.endsWith('.pdf')).sort()) {
  lines2025.push(...(await linesOfPdf(`${RAW}2025/${file}`)));
}

const list2026 = readList2026(await linesOfPdf(`${RAW}pmk-7-2026.pdf`, ...PAGES_2026));
const list2025 = readList2025(lines2025);

list2025.villages = recode(list2025.villages, list2026.villages, known, RENAMED);
// The lists print a total for each regency, and only the one of 2026 for each province.
checkList(list2025, known, [5]);
checkList(list2026, known, [2, 5]);

// Villages of Wilayah ID without an amount, so the pages can say so. Urban wards (kelurahan) never get Dana Desa.
const listed = new Set(list2026.villages.map(({ code }) => code));
const without = villages
  .filter(({ code, type }) => type !== 'kelurahan' && !listed.has(code))
  .map(({ code, name }) => ({ code, name, amount: '' }));
const lists = { 2025: list2025, 2026: { ...list2026, villages: [...list2026.villages, ...without] } };
const byCode = (a, b) => (a.code < b.code ? -1 : 1);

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

const needed = new Set(Object.values(lists).flatMap((list) => list.villages.map(({ code }) => code.slice(0, 8))));
const districts = (await readWilayah('districts.csv')).filter(({ code }) => needed.has(code));

if (districts.length !== needed.size) {
  throw new Error('Wilayah ID does not have all the kecamatan');
}

await writeFile(
  `${DATA}districts.csv`,
  toCsv(
    ['code', 'name'],
    districts.map(({ code, name }) => [code, name]),
  ),
);
console.log(`Without an amount in 2026: ${without.map(({ code, name }) => `${name} (${code})`).join(', ')}`);
console.log(`With a new code since 2025: ${list2025.villages.filter(({ oldCode }) => oldCode).length}`);
