import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { findGaps, readBudget as readBudgetRows, readFile, readPage } from './parse.js';

const readBudget = (xml, year) => readBudgetRows(readFile(xml), year);
const fixture = (name) => readFileSync(new URL(`fixtures/${name}.xml`, import.meta.url), 'utf8');
const row = (...cells) =>
  `<Row>${cells.map((cell) => `<Cell><Data ss:Type="String">${cell}</Data></Cell>`).join('')}</Row>`;
const file = (...rows) => [row('Akun', 'Anggaran', 'Realisasi', 'Persentase'), ...rows].join('');

test('a budget of today has the numbers of the portal, and adds up', () => {
  const budget = readBudget(fixture('2025-kab-bandung'), 2025);

  assert.deepEqual(budget.get('spending'), { plan: 7530316001855.6, actual: 6961435964181 });
  assert.deepEqual(budget.get('staff'), { plan: 2874995512259.8, actual: 2606427045409 });
  assert.deepEqual(budget.get('financing-out'), { plan: 10175000000, actual: 10175000000 });
  assert.deepEqual(findGaps(budget, 2025), []);
});

test('a budget from before 2016 has the same ids, and what goes out has no minus', () => {
  const budget = readBudget(fixture('2011-kab-bandung'), 2011);

  assert.deepEqual(budget.get('spending'), { plan: 2350772521066, actual: 2460240275222 });
  assert.deepEqual(budget.get('staff-indirect'), { plan: 1246523919354, actual: 1497933368060 });
  assert.deepEqual(budget.get('financing-out'), { plan: 155500000, actual: 8843407900 });
  assert.deepEqual(budget.get('lent') ?? null, null);
  assert.deepEqual(findGaps(budget, 2011), []);
});

test('a number like 1.35E+15 is read whole', () => {
  const budget = readBudget(file(row('Pendapatan Daerah', '1.3507015594247E+15', '0', '0')), 2025);

  assert.equal(budget.get('income').plan, 1350701559424700);
});

test('a region without a budget has no lines', () => {
  assert.equal(readBudget(file(), 2012).size, 0);
});

test('“Belanja Lainnya” is a group, and a line in it', () => {
  const budget = readBudget(
    file(
      row('Belanja Lainnya', '5', '7', '0'),
      row('Belanja Bunga', '5', '4', '0'),
      row('Belanja Lainnya', '0', '3', '0'),
    ),
    2020,
  );

  assert.deepEqual(budget.get('spending-other'), { plan: 5, actual: 7 });
  assert.deepEqual(budget.get('spending-rest'), { plan: 0, actual: 3 });
});

test('anything that we do not know stops the run', () => {
  assert.throws(() => readBudget(file(row('Belanja Baru', '1', '1', '100')), 2025), /Unknown line: Belanja Baru/);
  assert.throws(() => readBudget(file(row('PAD', 'x', '1', '100')), 2025), /not a number/);
  assert.throws(
    () => readBudget(file(row('Belanja Modal', '1', '1', '0'), row('Belanja Modal', '2', '1', '0')), 2025),
    /there twice/,
  );
  assert.throws(() => readBudget('<html>Error</html>', 2025), /Unexpected columns/);
});

test('a part that is missing shows as a gap', () => {
  const budget = readBudget(file(row('PAD', '5000', '9000', '0'), row('Pajak Daerah', '5000', '4000', '0')), 2025);

  assert.deepEqual(findGaps(budget, 2025), [{ id: 'own', field: 'actual', gap: 5000 }]);
});

test('the page of a budget has the lines of its file, rounded to 10 million', () => {
  const html = readFileSync(new URL('fixtures/2016-kab-yahukimo.html', import.meta.url), 'utf8');
  const budget = readBudgetRows(readPage(html), 2016);

  assert.deepEqual(budget.get('income'), { plan: 1525340000000, actual: 1449860000000 });
  assert.deepEqual(budget.get('staff'), { plan: 378890000000, actual: 338370000000 });
  assert.deepEqual(findGaps(budget, 2016, 50_000_000), []);
});
