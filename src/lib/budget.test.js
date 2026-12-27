import assert from 'node:assert/strict';
import test from 'node:test';
import { groupsOf, medianOf, ranksOf, SPENDING, summarize } from './budget.js';

const both = (amount) => ({ plan: amount * 2, actual: amount });

test('staff pay means the same before and after 2016', () => {
  const old = new Map([
    ['income', both(100)],
    ['own', both(20)],
    ['spending', both(100)],
    ['staff-indirect', both(40)],
    ['staff-direct', both(5)],
    ['goods', both(30)],
    ['capital', both(15)],
  ]);
  const today = new Map([
    ['income', both(100)],
    ['own', both(20)],
    ['spending', both(100)],
    ['staff', both(45)],
    ['goods', both(30)],
    ['capital', both(15)],
    ['spending-other', both(10)],
  ]);

  assert.deepEqual(summarize(old, 'actual'), summarize(today, 'actual'));
  assert.deepEqual(summarize(today, 'actual'), {
    income: 100,
    spending: 100,
    staffShare: 0.45,
    capitalShare: 0.15,
    ownShare: 0.2,
    planUsed: 0.5,
  });
  assert.deepEqual(groupsOf(today, 'spending', SPENDING, 'actual').at(-1), { id: 'spending-rest', amount: 10 });
});

test('a region without spending has no shares', () => {
  assert.equal(summarize(new Map(), 'actual').staffShare, null);
});

test('the median leaves out what is not known', () => {
  assert.equal(medianOf([3, null, 1, 2]), 2);
  assert.equal(medianOf([4, 1, 2, 3]), 2.5);
  assert.equal(medianOf([null]), null);
});

test('equal values share a rank', () => {
  assert.deepEqual(ranksOf([9, 5, 5, 1]), [1, 2, 2, 4]);
});
