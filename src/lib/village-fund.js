// The Dana Desa of each village, at build time.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { parseCsv, toCsv } from './csv.js';
import { DATA_DIR, regions } from './data.js';
import { anchor, localizeHref } from './i18n.js';
import * as m from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';

const DIR = path.join(DATA_DIR, 'village-fund');
const read = (name) => parseCsv(readFileSync(path.join(DIR, `${name}.csv`), 'utf8'));

export const fundYears = readdirSync(DIR)
  .flatMap((file) => (/^\d{4}\.csv$/.test(file) ? [Number(file.slice(0, 4))] : []))
  .sort((a, b) => a - b);
// The pages compare the two newest years.
export const [BEFORE, LATEST] = fundYears.slice(-2);

const PMK_2026 = 'https://jdih.kemenkeu.go.id/api/download/78d0134f-e7c2-4071-926e-9c48a0c05bfb/2026pmkeuangan007.pdf';
const PMK_2024 = 'https://jdih.kemenkeu.go.id/api/download/cfc17321-71d4-4f54-8b8b-065dfbe1012b/2024pmkeuangan108.pdf';
const methodLink = () => anchor(localizeHref('/sources/#dana-desa', getLocale()), m.fund_method());

// The sources and the texts of each year, for the year that is compared and for the newest one. They name the decrees
// and the facts of their year, so a new year needs its own here and in `messages/`.
const YEARS = {
  2025: {
    column: 'amount_2025',
    earlier: {
      note: () => m.fund_note_2025({ year: 2025 }),
      source: () =>
        m.source_fund_2025({
          year: 2025,
          link: anchor('https://djpk.kemenkeu.go.id/?p=57440', m.fund_djpk_link()),
          final: anchor(PMK_2024, 'PMK 108/2024'),
        }),
    },
  },
  2026: {
    column: 'regular_amount_2026',
    latest: {
      note: (values) => m.fund_note_2026({ year: 2026, ...values }),
      cap: (values) => m.fund_cap_2026({ year: 2026, ...values }),
      download: (values) => m.fund_download_2026({ year: 2026, link: methodLink(), ...values }),
      source: () => m.source_fund_2026({ year: 2026, link: anchor(PMK_2026, 'PMK 7/2026') }),
    },
  },
};

export function textsOf(year, role) {
  const texts = YEARS[year]?.[role];

  if (!texts) {
    throw new Error(
      `The Dana Desa of ${year} has no source and notes as the ${role} year: add them to YEARS in src/lib/village-fund.js`,
    );
  }

  return texts;
}

export const earlierTexts = textsOf(BEFORE, 'earlier');
export const latestTexts = textsOf(LATEST, 'latest');

// The national totals that the lists print: `villages` has an amount for each village, and `total` has all parts. A
// year without one of these two stops the build, because an empty cell would become 0.
export function totalsOf(rows, years) {
  const byYear = Object.fromEntries(years.map((year) => [year, {}]));

  for (const { year, part, amount } of rows) {
    if (!(Number(amount) > 0)) {
      throw new Error(`No amount of ${part} in ${year} in totals.csv`);
    }

    byYear[year][part] = Number(amount);
  }

  for (const year of years) {
    if (!byYear[year].villages || !byYear[year].total) {
      throw new Error(`totals.csv does not have the totals of ${year}`);
    }
  }

  return byYear;
}

export const totals = totalsOf(read('totals'), fundYears);

const byCode = new Map();

// The newest list is last, so its spelling of a name stays. An amount that a list does not have is null, never 0.
for (const year of [BEFORE, LATEST]) {
  for (const { code, name, amount, old_code: oldCode } of read(year)) {
    const village = byCode.get(code) ?? { code, amounts: { [BEFORE]: null, [LATEST]: null } };

    village.name = name;
    village.amounts[year] = amount ? Number(amount) : null;
    village.oldCode ||= oldCode;
    byCode.set(code, village);
  }
}

export const villages = [...byCode.values()].sort((a, b) => (a.code < b.code ? -1 : 1));

const districtNames = new Map(read('districts').map(({ code, name }) => [code, name]));

// Some villages of one kecamatan have the same name, and only the code tells them apart.
const nameOf = ({ code, name }) => `${code.slice(0, 8)} ${name.toLowerCase()}`;
const sameNames = Map.groupBy(villages, nameOf);

export const hasTwin = (village) => sameNames.get(nameOf(village)).length > 1;

// The sum of one year. Null when no village has an amount, so a page never shows 0 for it.
function sumOf(list, year) {
  const known = list.flatMap(({ amounts }) => amounts[year] ?? []);

  return known.length ? known.reduce((sum, amount) => sum + amount) : null;
}

// Of some villages: how many get Dana Desa in the newest year and how many get none, the sums, and the average.
export function figuresOf(list) {
  const count = list.filter(({ amounts }) => amounts[LATEST] !== null).length;
  const latest = sumOf(list, LATEST);

  return {
    count,
    none: list.length - count,
    before: sumOf(list, BEFORE),
    latest,
    average: count ? latest / count : null,
  };
}

// The villages of each province (2 characters of the code), and of each city or regency (5).
const ofRegion = new Map([2, 5].flatMap((length) => [...Map.groupBy(villages, ({ code }) => code.slice(0, length))]));

// The villages of a region, by kecamatan. Null when it has none, such as a city with only wards.
function areaOf(code) {
  const list = ofRegion.get(code);

  if (!list) {
    return null;
  }

  const districts = Map.groupBy(list, (village) => village.code.slice(0, 8));

  return {
    ...figuresOf(list),
    districts: [...districts].map(([district, inDistrict]) => ({
      name: districtNames.get(district),
      villages: inDistrict,
    })),
  };
}

export const fundAreas = new Map(
  regions.flatMap((region) => {
    const area = areaOf(region.code);

    return area ? [[region.code, area]] : [];
  }),
);

// The amount that the most villages get in the newest year: the PMK moves what is above it to less developed villages.
function mostCommon() {
  const counts = new Map();

  for (const { amounts } of villages) {
    if (amounts[LATEST] !== null) {
      counts.set(amounts[LATEST], (counts.get(amounts[LATEST]) ?? 0) + 1);
    }
  }

  const [amount, count] = [...counts].sort(([, a], [, b]) => b - a)[0];

  return { amount, count };
}

export const cap = mostCommon();

// How much an amount grew or shrank, as a share. Null when one of the two is not there.
export const changeOf = ({ amounts }) =>
  amounts[BEFORE] === null || amounts[LATEST] === null ? null : amounts[LATEST] / amounts[BEFORE] - 1;

export function fundCsv() {
  return toCsv(
    ['code', 'district', 'name', YEARS[BEFORE].column, YEARS[LATEST].column],
    villages.map(({ code, name, amounts }) => [
      code,
      districtNames.get(code.slice(0, 8)),
      name,
      amounts[BEFORE],
      amounts[LATEST],
    ]),
  );
}
