import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { compareWithNational, findGaps, lostFrom, readBudget as readBudgetRows, readFile, readPage } from './parse.js';

const readBudget = (xml, year) => readBudgetRows(readFile(xml), year);
const fixture = (name) => readFileSync(new URL(`fixtures/${name}.xml`, import.meta.url), 'utf8');
const row = (...cells) =>
  `<Row>${cells.map((cell) => `<Cell><Data ss:Type="String">${cell}</Data></Cell>`).join('')}</Row>`;
// The lines that every budget has.
const INCOME = row('Pendapatan Daerah', '9000', '9000', '100');
const SPENDING = row('Belanja Daerah', '9000', '9000', '100');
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
  const budget = readBudget(file(row('Pendapatan Daerah', '1.3507015594247E+15', '0', '0'), SPENDING), 2025);

  assert.equal(budget.get('income').plan, 1350701559424700);
});

test('a region without a budget has no lines', () => {
  assert.equal(readBudget(file(), 2012).size, 0);
});

test('“Belanja Lainnya” is a group, and a line in it', () => {
  const budget = readBudget(
    file(
      INCOME,
      SPENDING,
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
  assert.throws(() => readBudget(file(row('PAD', 'x', '1', '100')), 2025), /three numbers/);
  assert.throws(
    () => readBudget(file(row('Belanja Modal', '1', '1', '0'), row('Belanja Modal', '2', '1', '0')), 2025),
    /there twice/,
  );
  assert.throws(() => readBudget('<html>Error</html>', 2025), /0 rows/);
  assert.throws(() => readBudget(row('Akun', 'Realisasi', 'Anggaran', 'Persentase'), 2025), /Unexpected columns/);
});

test('a part that is missing shows as a gap', () => {
  const budget = readBudget(
    file(INCOME, row('PAD', '5000', '9000', '0'), row('Pajak Daerah', '5000', '4000', '0'), SPENDING),
    2025,
  );

  assert.deepEqual(
    findGaps(budget, 2025).filter(({ id }) => id === 'own'),
    [{ id: 'own', field: 'actual', gap: 5000 }],
  );
});

test('the page of a budget has the lines of its file, rounded to 10 million', () => {
  const html = readFileSync(new URL('fixtures/2016-kab-yahukimo.html', import.meta.url), 'utf8');
  const budget = readBudgetRows(readPage(html), 2016);

  assert.deepEqual(budget.get('income'), { plan: 1525340000000, actual: 1449860000000 });
  assert.deepEqual(budget.get('staff'), { plan: 378890000000, actual: 338370000000 });
  assert.deepEqual(findGaps(budget, 2016, 50_000_000), []);
});

test('the page of a regency before it was founded has no budget', () => {
  const html = readFileSync(new URL('fixtures/2014-kab-buton-tengah.html', import.meta.url), 'utf8');

  assert.equal(readBudgetRows(readPage(html), 2014).size, 0);
});

test('a file that is not whole is not a budget', () => {
  assert.throws(() => readBudget(file(row('Pendapatan Daerah', '', '1', '0'), SPENDING), 2025), /three numbers/);
  // Without its cell, the percentage would become the real income.
  assert.throws(() => readBudget(file(row('Pendapatan Daerah', '5', '0'), SPENDING), 2025), /three numbers/);
  assert.throws(() => readBudget(file(row('Pendapatan Daerah', '5', '5', ''), SPENDING), 2025), /three numbers/);
  assert.throws(() => readBudget(file(row('Pendapatan Daerah', '1E999', '5', '0'), SPENDING), 2025), /three numbers/);
  assert.throws(() => readBudget(file(INCOME), 2025), /missing, see spending/);
  assert.throws(() => readBudget(file(SPENDING), 2025), /missing, see income/);
  assert.throws(() => readBudget(file(INCOME, SPENDING, row('Pajak Daerah', '1', '1', '1')), 2025), /missing, see tax/);
  assert.throws(() => readFile(file(INCOME, '<Row ss:Height="9"></Row>')), /3 rows, and 2 are readable/);
  assert.throws(() => readPage('<html><table><tr class="new"></tr></table></html>'), /0 rows/);
});

test('a missing part of one region shows in the national total', () => {
  const national = readBudget(fixture('2025-kab-bandung'), 2025);
  const other = new Map(national);

  assert.deepEqual(compareWithNational([national], national, 2025, 1000), []);
  other.delete('financing-out');
  assert.deepEqual(compareWithNational([other], national, 2025, 1000), [
    'financing-out.plan: ours 0, theirs 10175000000',
    'financing-out.actual: ours 0, theirs 10175000000',
  ]);
});

test('a region that loses its plan or its real spending is lost', () => {
  const saved = [
    { code: '32.04', account: 'spending', plan: '9', actual: '5' },
    { code: '32.05', account: 'spending', plan: '9', actual: '0' },
  ];
  const now = (actual) =>
    new Map(['32.04', '32.05'].map((code) => [code, new Map([['spending', { plan: 9, actual }]])]));

  assert.deepEqual(lostFrom(saved, now(4)), []);
  assert.deepEqual(lostFrom(saved, now(0)), ['32.04']);
  assert.deepEqual(lostFrom(saved, new Map()), ['32.04', '32.05']);
});
