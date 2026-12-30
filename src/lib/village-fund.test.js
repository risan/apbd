// The numbers in `data/village-fund/`.
import assert from 'node:assert/strict';
import test from 'node:test';
import { regions } from './data.js';
import { BEFORE, cap, changeOf, fundAreas, fundCsv, fundYears, LATEST, totals, villages } from './village-fund.js';

test('in both years, the villages add up to the printed total, and the parts to the total of the country', () => {
  for (const year of fundYears) {
    const sum = villages.reduce((total, { amounts }) => total + (amounts[year] ?? 0), 0);
    const { total, ...parts } = totals[year];

    assert.equal(sum, parts.villages, String(year));
    assert.equal(
      Object.values(parts).reduce((a, b) => a + b),
      total,
      String(year),
    );
  }

  assert.equal(totals[2026].villages, 25e12);
  assert.equal(totals[2025].villages, 69e12);
});

test('each village has its own code, a kecamatan with a name, and a region with a page', () => {
  assert.equal(new Set(villages.map(({ code }) => code)).size, villages.length);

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

// The pages show thousands of rupiah, and a missing amount as a dash.
test('an amount is whole thousands, or not there', () => {
  for (const { amounts } of villages) {
    for (const amount of Object.values(amounts)) {
      assert.ok(amount === null || (amount > 0 && amount % 1000 === 0));
    }
  }

  const without = villages.filter(({ amounts }) => amounts[LATEST] === null);

  assert.equal(without.length, 6);
  assert.equal(changeOf(without[0]), null);
  assert.equal(changeOf({ amounts: { [BEFORE]: 4, [LATEST]: 1 } }), -0.75);
});

test('many villages get exactly the same amount', () => {
  assert.deepEqual(cap, { amount: 373456000, count: 17680 });
});

test('the CSV file has an empty cell for a missing amount', () => {
  const lines = fundCsv().trim().split('\n');

  assert.equal(lines[0], `code,district,name,amount_${BEFORE},amount_${LATEST}`);
  assert.equal(lines.length, villages.length + 1);
  assert.ok(lines.includes('36.02.06.2001,Leuwidamar,Kanekes,,'));
});
