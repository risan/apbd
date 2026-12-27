// Finds the reports of the ministry that look wrong. The ministry publishes what each region sends, also when a part is
// missing or everything is counted twice.
import { groupsOf, medianOf, SPENDING } from './budget.js';

// The end of a year must be the start of the next one, and the money of a plan must be enough for it.
const BALANCE_LIMIT = 0.05;
const EXACT_BALANCE = 0.001;
// Every region pays staff, buys things and invests: the lowest share of staff is 2%, in a new province.
const LOWEST_SHARES = { staff: 0.01, goods: 0.001, capital: 0.001 };
// A total this far from the plan and also from the years around it.
const TOTAL_LIMITS = [0.6, 1.5];
// One total can be very high in a good year, and its balance fits then. But never this high.
const IMPOSSIBLE_TOTAL = 2;

const amountOf = (budget, id, field = 'actual') => budget?.get(id)?.[field] ?? 0;
// Some reports have what goes out below zero.
const leftOf = (budget, field) =>
  amountOf(budget, 'income', field) -
  amountOf(budget, 'spending', field) +
  amountOf(budget, 'financing-in', field) -
  Math.abs(amountOf(budget, 'financing-out', field));

// The gap between the money that is left and the start of the next report, as a part of the spending. Null when the next
// report does not have its start yet.
export function balanceGapOf(budget, next) {
  const start = amountOf(next, 'carried-over');

  if (!start) {
    return null;
  }

  const gapTo = (amount) => Math.abs(leftOf(budget, 'actual') - amount) / amountOf(budget, 'spending');
  // The next report can be the one that is wrong: some have the start twice, with the other sign, or right only in the
  // plan. That is certain only when the numbers fit then.
  const mistakes = [-start, start / 2, amountOf(next, 'carried-over', 'plan')].filter(Boolean).map(gapTo);
  const corrected = Math.min(...mistakes);

  return corrected <= EXACT_BALANCE ? Math.min(gapTo(start), corrected) : gapTo(start);
}

function hasMissingPart(budget, field) {
  const spending = amountOf(budget, 'spending', field);

  return (
    !(spending > 0) ||
    !(amountOf(budget, 'income', field) > 0) ||
    groupsOf(budget, 'spending', SPENDING, field).some(
      ({ id, amount }) => id in LOWEST_SHARES && !(amount / spending > LOWEST_SHARES[id]),
    )
  );
}

// A plan must have the money for its spending, and must not leave any.
export const isPlanBalanced = (budget) =>
  Math.abs(leftOf(budget, 'plan')) <= BALANCE_LIMIT * amountOf(budget, 'spending', 'plan');

export function problemOfPlan(budget) {
  if (hasMissingPart(budget, 'plan')) {
    return 'missing';
  }

  return isPlanBalanced(budget) ? null : 'plan';
}

// Why the actual numbers of a report look wrong, or null.
export function problemOfActual(budget, next) {
  if (hasMissingPart(budget, 'actual')) {
    return 'missing';
  }

  return balanceGapOf(budget, next) > BALANCE_LIMIT ? 'balance' : null;
}

// `around` has the good reports of the years next to it.
export function hasWrongTotal(budget, next, around) {
  if (!around.length) {
    return false;
  }

  const gap = balanceGapOf(budget, next);
  const ratios = ['income', 'spending'].map((id) => {
    const amount = amountOf(budget, id);

    return [amount / amountOf(budget, id, 'plan'), amount / medianOf(around.map((other) => amountOf(other, id)))];
  });
  const far = ratios.filter((pair) => pair.every((ratio) => ratio < TOTAL_LIMITS[0] || ratio > TOTAL_LIMITS[1]));

  // When everything is counted twice, the money that is left is too, and that can be too little to see in the balance.
  return (
    ratios.every((pair) => pair.every((ratio) => ratio > TOTAL_LIMITS[1])) ||
    far.some(([ofPlan]) => ofPlan > IMPOSSIBLE_TOTAL) ||
    (far.length > 0 && !(gap !== null && gap <= EXACT_BALANCE))
  );
}

// In a year with final reports, most of them fit the next year exactly.
export function isPreliminary(gaps) {
  const known = gaps.filter((gap) => gap !== null);

  return known.length > 0 && known.filter((gap) => gap <= EXACT_BALANCE).length < known.length / 2;
}
