import assert from 'node:assert/strict';
import test from 'node:test';
import { bestYear, commonYears, compare, numbersOf } from './versus.js';

const good = (numbers) => ({ numbers, income: 200, spending: 100, lines: {} });
// A budget that looks wrong keeps its lines, but has no totals.
const wrong = { numbers: 'actual', doubtful: 'balance', lines: {} };

test('only years with good numbers in both regions are compared', () => {
  const one = { years: { 2024: good('actual'), 2025: good('actual'), 2026: good('plan') } };
  const other = { years: { 2024: good('actual'), 2025: wrong, 2026: good('plan') } };

  assert.deepEqual(commonYears([one, other]), ['2026', '2024']);
  assert.equal(bestYear([one, other]), '2024');
});

test('a plan is the first choice only without final numbers', () => {
  const file = { years: { 2025: wrong, 2026: good('plan') } };

  assert.equal(bestYear([file, file]), '2026');
  assert.equal(bestYear([file, { years: {} }]), undefined);
});

test('a year uses its own numbers, and has amounts per person only when we know the population', () => {
  const lines = {
    income: { plan: 1, actual: 200 },
    spending: { plan: 1, actual: 100 },
    staff: { plan: 1, actual: 40 },
  };
  const file = { population: 10, years: { 2022: { ...good('actual'), lines }, 2025: { ...good('actual'), lines } } };
  const { parts, perPerson } = numbersOf(file, '2025');

  assert.deepEqual(perPerson, { income: 20, spending: 10 });
  assert.deepEqual(
    parts.find(({ id }) => id === 'staff'),
    { id: 'staff', amount: 40, share: 0.4 },
  );
  assert.equal(numbersOf(file, '2022').perPerson, null);
});

test('the text says how the second amount compares with the first', () => {
  assert.equal(compare(100, 125).word, 'more');
  assert.equal(compare(100, 125).share, 0.25);
  assert.equal(compare(100, 80).word, 'less');
  assert.equal(compare(1000, 1004).word, 'same');
});
