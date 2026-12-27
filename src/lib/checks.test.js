import assert from 'node:assert/strict';
import test from 'node:test';
import { balanceGapOf, isPreliminary, problemOf } from './checks.js';

// 100 comes in and 95 goes out, so 15 of the 10 from last year is left.
const budget = (changes = {}) =>
  new Map(
    Object.entries({
      income: [100, 100],
      spending: [100, 95],
      staff: [40, 40],
      goods: [30, 30],
      capital: [20, 20],
      'financing-in': [10, 10],
      'carried-over': [10, 10],
      ...changes,
    }).map(([id, [plan, actual]]) => [id, { plan, actual }]),
  );
const startingWith = (plan, actual) => budget({ 'carried-over': [plan, actual] });
const next = startingWith(15, 15);
const around = [budget(), budget()];

test('a report that fits the years around it has no problem', () => {
  assert.equal(problemOf(budget(), next, around), null);
  assert.equal(problemOf(budget(), null, []), null);
});

test('a report without a part of the spending is not right', () => {
  for (const id of ['income', 'spending', 'staff', 'goods', 'capital']) {
    assert.equal(problemOf(budget({ [id]: [40, 0] }), next, around), 'missing', id);
  }
});

test('the end of a year must be the start of the next one', () => {
  assert.equal(problemOf(budget(), startingWith(3, 3), around), 'balance');
  assert.equal(problemOf(budget(), startingWith(-15, -15), around), null);
  // A part of the income is not there, so more went out than there was.
  assert.equal(problemOf(budget({ income: [100, 70] }), next, around), 'balance');
  // Here the next report is wrong: it has its start twice, or right only in the plan.
  assert.equal(problemOf(budget(), startingWith(30, 30), around), null);
  assert.equal(problemOf(budget(), startingWith(15, 3), around), null);
});

test('a report with everything twice is not right, although its parts add up', () => {
  const twice = new Map([...budget()].map(([id, { plan, actual }]) => [id, { plan, actual: actual * 2 }]));

  assert.equal(problemOf(twice, null, around), 'total');
  // The gap in the balance is small then, as of Kota Samarinda in 2025.
  assert.equal(problemOf(budget({ income: [100, 181], spending: [100, 180] }), startingWith(12, 12), around), 'total');
});

test('a very good year is right when its balance fits, but not a total of more than twice the plan', () => {
  assert.equal(problemOf(budget({ income: [100, 160] }), startingWith(75, 75), around), null);
  assert.equal(problemOf(budget({ income: [100, 250] }), startingWith(165, 165), around), 'total');
});

test('a year is preliminary when most reports do not fit exactly', () => {
  assert.equal(balanceGapOf(budget(), next), 0);
  assert.equal(balanceGapOf(budget(), startingWith(15, 0)), null);
  assert.equal(isPreliminary([0, 0, 0.02, null]), false);
  assert.equal(isPreliminary([0, 0.01, 0.02, null]), true);
  assert.equal(isPreliminary([null]), false);
});
