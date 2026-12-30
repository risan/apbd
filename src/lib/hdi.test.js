import assert from 'node:assert/strict';
import test from 'node:test';
import { HDI_YEAR, hdi, LAST_FULL_YEAR, regions } from './data.js';
import { formatIndex } from './format.js';
import { groupsOf, hdiFrom, hdiYearOf, linkOf, pointsOf } from './hdi.js';

const points = (indexes) => indexes.map((index, place) => ({ perPerson: place + 1, index }));

test('the file has a row for each year, and an empty cell is no number', () => {
  const read = hdiFrom('date,11,11.10\n2024,75.5,\n2025,75,70.25\n');

  assert.deepEqual([...read.keys()], [2024, 2025]);
  assert.deepEqual([...read.get(2024)], [['11', 75.5]]);
  assert.equal(read.get(2025).get('11.10'), 70.25);

  for (const wrong of ['x', '-1', '750', '75,5', '75.555']) {
    assert.throws(() => hdiFrom(`date,11\n2025,"${wrong}"\n`), /Not an index/);
  }
});

test('data/hdi.csv has the index of every region', () => {
  for (const year of [2022, 2025]) {
    assert.deepEqual(
      regions.filter(({ code }) => !(hdi.get(year).get(code) > 0 && hdi.get(year).get(code) < 100)),
      [],
    );
  }

  assert.ok(HDI_YEAR <= LAST_FULL_YEAR && hdi.has(HDI_YEAR));
});

test('the year of the page is the newest one with final budgets and the index', () => {
  const read = hdiFrom('date,11,12\n2023,70,71\n2024,70,71\n2025,70,71\n2026,70,\n');
  const codes = ['11', '12'];

  // 2026 does not have every region yet.
  assert.equal(hdiYearOf(read, 2026, codes), 2025);
  assert.equal(hdiYearOf(read, 2024, codes), 2024);
});

test('a region without a report or without the index has no dot', () => {
  const list = [
    { code: 'a', population: 10 },
    { code: 'b', population: 10 },
    { code: 'c', population: 10 },
  ];
  const spendingOf = ({ code }) => (code === 'b' ? null : 50);
  const indexes = new Map([
    ['a', 70],
    ['b', 71],
  ]);

  assert.deepEqual(pointsOf(list, spendingOf, indexes), [{ code: 'a', population: 10, perPerson: 5, index: 70 }]);
});

test('the answer follows the order of the two numbers, and a weak link is none', () => {
  assert.equal(linkOf(points([60, 62, 61, 70, 80])), 'higher');
  assert.equal(linkOf(points([80, 70, 71, 62, 60])), 'lower');
  assert.equal(linkOf(points([70, 60, 80, 72, 62])), 'none');
});

test('the groups go from low to high spending, with a median for each kind', () => {
  const list = [
    [30, 'kota', 80],
    [10, 'kabupaten', 70],
    [50, 'kabupaten', 66],
    [20, 'kabupaten', 74],
    [40, 'kabupaten', 68],
  ].map(([perPerson, type, index]) => ({ perPerson, type, index }));

  assert.deepEqual(groupsOf(list, 2), [
    { from: 10, to: 30, count: 3, median: 74, regencies: 72, cities: 80 },
    { from: 40, to: 50, count: 2, median: 67, regencies: 67, cities: null },
  ]);
});

test('the median of the index is exact in its two decimals', () => {
  const list = [82.41, 82.8].map((index) => ({ perPerson: 1, type: 'kota', index }));
  const [{ cities, median }] = groupsOf(list, 1);

  assert.deepEqual([formatIndex(cities, 'id'), formatIndex(median, 'id')], ['82,61', '82,61']);
});

test('the index has two decimals, as BPS writes it', () => {
  assert.equal(formatIndex(74.775, 'id'), '74,78');
  assert.equal(formatIndex(75, 'en'), '75.00');
  assert.equal(formatIndex(null, 'id'), '–');
});
