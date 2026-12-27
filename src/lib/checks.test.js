import assert from 'node:assert/strict';
import test from 'node:test';
import { balanceGapOf, isPreliminary, problemOfPlan, problemsOfActual } from './checks.js';

// 100 comes in and 95 goes out, so 15 of the 10 from last year is left. In the plan, nothing is left.
const budget = (changes = {}) =>
  new Map(
    Object.entries({
      income: [90, 100],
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

// The problem of the last report, after good ones in the two years before.
const problemOfActual = (last, following = null) => {
  const budgets = new Map([
    [2023, startingWith(15, 15)],
    [2024, last],
  ]);

  if (following) {
    budgets.set(2025, following);
  }

  return problemsOfActual(new Map([[2022, budget()], ...budgets]), [2022, 2023, 2024]).get(2024);
};
const twiceOf = (report) => new Map([...report].map(([id, { plan, actual }]) => [id, { plan, actual: actual * 2 }]));

test('a report that fits the years around it has no problem', () => {
  assert.equal(problemOfActual(budget(), next), null);
  assert.equal(problemOfActual(budget(), null), null);
  assert.equal(problemOfPlan(budget()), null);
});

test('a report or a plan without a part is not right', () => {
  for (const id of ['income', 'spending', 'staff', 'goods', 'capital']) {
    assert.equal(problemOfActual(budget({ [id]: [40, 0] }), next), 'missing', id);
    assert.equal(problemOfPlan(budget({ [id]: [0, 40] })), 'missing', id);
  }
});

test('the end of a year must be the start of the next one', () => {
  assert.equal(problemOfActual(budget(), startingWith(3, 3)), 'balance');
  // More went out than there was, and the next report says so too, as of Kabupaten Kepulauan Sula in 2013.
  assert.equal(problemOfActual(budget({ income: [90, 70] }), startingWith(-15, -15)), null);
  assert.equal(problemOfActual(budget({ income: [90, 70] }), next), null);
  // What goes out of the financing can be below zero, as of Kabupaten Banyumas in 2021.
  assert.equal(balanceGapOf(budget({ 'financing-out': [-5, -5] }), startingWith(10, 10)), 0);
});

test('a mistake in the next report is no problem only when the numbers fit without it', () => {
  assert.equal(problemOfActual(budget(), startingWith(30, 30)), null);
  assert.equal(problemOfActual(budget(), startingWith(15, 3)), null);
  // As of Kabupaten Kotabaru in 2014 and Kabupaten Asmat in 2023: nearer, but still not right.
  assert.equal(problemOfActual(budget(), startingWith(12, 60)), 'balance');
  assert.equal(problemOfActual(budget(), startingWith(27, 27)), 'balance');
});

test('a plan must have the money for its spending', () => {
  assert.equal(problemOfPlan(budget({ income: [70, 100] })), 'plan');
  assert.equal(problemOfPlan(budget({ income: [110, 100] })), 'plan');
  assert.equal(problemOfPlan(budget({ income: [88, 100] })), null);
});

test('a report with everything twice is not right, also when almost nothing is left', () => {
  assert.equal(problemOfActual(twiceOf(budget())), 'total');
  assert.equal(problemOfActual(twiceOf(budget()), startingWith(30, 30)), 'total');
  // Less than 1.5 times the plan, but far above the years before.
  assert.equal(problemOfActual(budget({ income: [140, 200], spending: [140, 190] }), startingWith(20, 20)), 'total');
});

test('a report with everything twice says nothing about the year before, and needs no other years', () => {
  // As of Kabupaten Tuban when its 2025 is doubled: the gap of 2024 is small, but not against a doubled start.
  const problems = problemsOfActual(
    new Map([
      [2024, budget()],
      [2025, twiceOf(startingWith(13, 13))],
    ]),
    [2024, 2025],
  );

  assert.deepEqual(
    [...problems],
    [
      [2024, null],
      [2025, 'total'],
    ],
  );
  assert.equal(problemsOfActual(new Map([[2025, twiceOf(budget())]]), [2025]).get(2025), 'total');
});

test('one very high or low total is right when its balance fits, but not more than twice the plan', () => {
  assert.equal(problemOfActual(budget({ income: [100, 160] }), startingWith(75, 75)), null);
  assert.equal(problemOfActual(budget({ income: [100, 160] }), startingWith(74, 74)), 'total');
  assert.equal(problemOfActual(budget({ income: [100, 160] })), 'total');
  assert.equal(problemOfActual(budget({ income: [100, 250] }), startingWith(165, 165)), 'total');
  assert.equal(problemOfActual(budget({ income: [100, 50] })), 'total');
});

test('a year is preliminary when most reports do not fit exactly', () => {
  assert.equal(balanceGapOf(budget(), next), 0);
  assert.equal(balanceGapOf(budget(), startingWith(15, 0)), null);
  assert.equal(isPreliminary([0, 0, 0.02, null]), false);
  assert.equal(isPreliminary([0, 0.01, 0.02, null]), true);
  assert.equal(isPreliminary([null]), false);
});
