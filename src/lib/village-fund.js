// The Dana Desa of each village, at build time.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { parseCsv, toCsv } from './csv.js';
import { DATA_DIR, regions } from './data.js';

const DIR = path.join(DATA_DIR, 'village-fund');
const read = (name) => parseCsv(readFileSync(path.join(DIR, `${name}.csv`), 'utf8'));

export const fundYears = readdirSync(DIR)
  .flatMap((file) => (/^\d{4}\.csv$/.test(file) ? [Number(file.slice(0, 4))] : []))
  .sort((a, b) => a - b);
// The pages compare the two newest years.
export const [BEFORE, LATEST] = fundYears.slice(-2);

// The national totals that the lists print: `villages` has an amount for each village, and `total` has all parts.
export const totals = Object.fromEntries(fundYears.map((year) => [year, {}]));

for (const { year, part, amount } of read('totals')) {
  totals[year][part] = Number(amount);
}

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
const sumOf = (list, year) => list.reduce((sum, { amounts }) => sum + (amounts[year] ?? 0), 0);

// The villages of a province, city or regency, by kecamatan. Null when it has none, such as a city with only wards.
function areaOf(code) {
  const list = villages.filter((village) => village.code.startsWith(`${code}.`));

  if (!list.length) {
    return null;
  }

  const count = list.filter(({ amounts }) => amounts[LATEST] !== null).length;
  const districts = Map.groupBy(list, (village) => village.code.slice(0, 8));

  return {
    count,
    before: sumOf(list, BEFORE),
    latest: sumOf(list, LATEST),
    average: sumOf(list, LATEST) / count,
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
    ['code', 'district', 'name', `amount_${BEFORE}`, `amount_${LATEST}`],
    villages.map(({ code, name, amounts }) => [
      code,
      districtNames.get(code.slice(0, 8)),
      name,
      amounts[BEFORE],
      amounts[LATEST],
    ]),
  );
}
