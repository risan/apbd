import assert from 'node:assert/strict';
import test from 'node:test';
import {
  balanceGapOf,
  hasWrongTotal,
  isPlanBalanced,
  isPreliminary,
  problemOfActual,
  problemOfPlan,
} from './checks.js';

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
const around = [budget(), budget()];

test('a report that fits the years around it has no problem', () => {
  assert.equal(problemOfActual(budget(), next), null);
  assert.equal(problemOfActual(budget(), null), null);
  assert.equal(problemOfPlan(budget()), null);
  assert.equal(hasWrongTotal(budget(), next, around), false);
  assert.equal(hasWrongTotal(budget(), next, []), false);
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
  assert.equal(isPlanBalanced(budget({ income: [88, 100] })), true);
});

test('a report with everything twice is not right, also when almost nothing is left', () => {
  const twice = new Map([...budget()].map(([id, { plan, actual }]) => [id, { plan, actual: actual * 2 }]));

  assert.equal(hasWrongTotal(twice, null, around), true);
  assert.equal(hasWrongTotal(twice, startingWith(30, 30), around), true);
});

test('one very high or low total is right when its balance fits, but not more than twice the plan', () => {
  assert.equal(hasWrongTotal(budget({ income: [100, 160] }), startingWith(75, 75), around), false);
  assert.equal(hasWrongTotal(budget({ income: [100, 160] }), startingWith(74, 74), around), true);
  assert.equal(hasWrongTotal(budget({ income: [100, 160] }), null, around), true);
  assert.equal(hasWrongTotal(budget({ income: [100, 250] }), startingWith(165, 165), around), true);
  assert.equal(hasWrongTotal(budget({ income: [100, 50] }), null, around), true);
});

test('a year is preliminary when most reports do not fit exactly', () => {
  assert.equal(balanceGapOf(budget(), next), 0);
  assert.equal(balanceGapOf(budget(), startingWith(15, 0)), null);
  assert.equal(isPreliminary([0, 0, 0.02, null]), false);
  assert.equal(isPreliminary([0, 0.01, 0.02, null]), true);
  assert.equal(isPreliminary([null]), false);
});
