// The numbers in `data/village-fund/`, and what the pages make of them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseCsv } from './csv.js';
import { regions } from './data.js';
import {
  BEFORE,
  cap,
  changeOf,
  figuresOf,
  fundAreas,
  fundCsv,
  fundYears,
  hasTwin,
  LATEST,
  textsOf,
  totals,
  totalsOf,
  villages,
} from './village-fund.js';

// Each file by itself, as it is on disk. A new year is checked like the others.
for (const year of fundYears) {
  test(`${year}: one row for each village, whole thousands, and the printed totals`, () => {
    const rows = parseCsv(readFileSync(`data/village-fund/${year}.csv`, 'utf8'));
    const amounts = rows.flatMap(({ amount }) => (amount ? [Number(amount)] : []));
    const { total, ...parts } = totals[year];

    assert.equal(new Set(rows.map(({ code }) => code)).size, rows.length);
    assert.ok(rows.every(({ code }) => /^\d\d\.\d\d\.\d\d\.\d{4}$/.test(code)));
    // The pages show thousands of rupiah.
    assert.ok(amounts.every((amount) => amount > 0 && amount % 1000 === 0));
    assert.equal(
      amounts.reduce((sum, amount) => sum + amount),
      parts.villages,
    );
    assert.equal(
      Object.values(parts).reduce((sum, amount) => sum + amount),
      total,
    );
  });
}

// Article 17 of PMK 7/2026 has 75,266 villages, and 75,260 of them get Dana Desa.
test('the two years have the numbers of their decrees', () => {
  const rows = parseCsv(readFileSync('data/village-fund/2026.csv', 'utf8'));

  assert.equal(totals[2025].villages, 69e12);
  assert.equal(totals[2026].villages, 25e12);
  assert.equal(rows.length, 75266);
  assert.equal(rows.filter(({ amount }) => amount).length, 75260);
});

test('each village has a kecamatan with a name, and a region with a page', () => {
  const inPages = [...fundAreas]
    .filter(([code]) => code.includes('.'))
    .flatMap(([, { districts }]) => districts)
    .flatMap(({ name, villages: inDistrict }) => {
      assert.ok(name);

      return inDistrict;
    });

  assert.equal(inPages.length, villages.length);
  assert.equal([...fundAreas.keys()].filter((code) => !code.includes('.')).length, 37);
  assert.equal(regions.filter(({ code }) => code.includes('.') && fundAreas.has(code)).length, 434);
});

test('a region counts the villages that get Dana Desa apart from those that get none', () => {
  const lebak = fundAreas.get('36.02');

  assert.equal(lebak.count, 339);
  assert.equal(lebak.none, 1);
  assert.equal(lebak.average, lebak.latest / 339);
});

test('an amount that is not there stays unknown, and is never 0', () => {
  const village = (before, latest) => ({ amounts: { [BEFORE]: before, [LATEST]: latest } });

  assert.deepEqual(figuresOf([village(4000, null), village(null, null)]), {
    count: 0,
    none: 2,
    before: 4000,
    latest: null,
    average: null,
  });
  assert.deepEqual(figuresOf([village(null, 3000), village(null, 1000)]), {
    count: 2,
    none: 0,
    before: null,
    latest: 4000,
    average: 2000,
  });
  assert.equal(changeOf(village(null, 1)), null);
  assert.equal(changeOf(village(4, 1)), -0.75);
});

test('a total that is empty or not there stops the build', () => {
  const rows = [
    { year: '2025', part: 'villages', amount: '1' },
    { year: '2025', part: 'total', amount: '1' },
  ];

  assert.deepEqual(totalsOf(rows, [2025]), { 2025: { villages: 1, total: 1 } });
  assert.throws(() => totalsOf([{ ...rows[0], amount: '' }, rows[1]], [2025]), /No amount of villages in 2025/);
  assert.throws(() => totalsOf([rows[0]], [2025]), /does not have the totals of 2025/);
  assert.throws(() => totalsOf(rows, [2025, 2026]), /does not have the totals of 2026/);
});

test('a year without its own source and notes stops the build', () => {
  assert.throws(() => textsOf(2027, 'latest'), /2027 has no source and notes as the latest year/);
  // The texts of the newest year are not those of an earlier one.
  assert.throws(() => textsOf(2026, 'earlier'), /2026 has no source and notes as the earlier year/);
  assert.ok(textsOf(2025, 'earlier') && textsOf(2026, 'latest'));
});

test('two villages of a kecamatan with one name are marked', () => {
  const twins = villages.filter(hasTwin).map(({ code }) => code);

  assert.deepEqual(twins, ['71.02.11.2003', '71.02.11.2018', '94.03.01.2011', '94.03.01.2018']);
});

test('many villages get exactly the same amount', () => {
  assert.deepEqual(cap, { amount: 373456000, count: 17680 });
});

test('the CSV file names what each year has, and has an empty cell for a missing amount', () => {
  const lines = fundCsv().trim().split('\n');

  assert.equal(lines[0], 'code,district,name,amount_2025,regular_amount_2026');
  assert.equal(lines.length, villages.length + 1);
  assert.ok(lines.includes('36.02.06.2001,Leuwidamar,Kanekes,,'));
});
