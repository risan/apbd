// Finds the reports of the ministry that cannot be right. The ministry publishes what each region sends, also when a
// part is missing or everything is counted twice.
import { groupsOf, medianOf, SPENDING } from './budget.js';

// The end of a year must be the start of the next one. Most reports fit to the rupiah.
const BALANCE_LIMIT = 0.05;
const EXACT_BALANCE = 0.001;
// Every region pays staff, buys things and invests: the lowest share of staff is 2%, in a new province.
const LOWEST_SHARES = { staff: 0.01, goods: 0.001, capital: 0.001 };
// A total this far from the plan and also from the years around it.
const TOTAL_LIMITS = [0.6, 1.5];
// A region can have a very good year, and its balance fits then. But never this good.
const IMPOSSIBLE_TOTAL = 2;

const actualOf = (budget, id) => budget?.get(id)?.actual ?? 0;
const isFar = (ratio) => ratio < TOTAL_LIMITS[0] || ratio > TOTAL_LIMITS[1];

// The gap between the money that is left and the start of the next report, as a part of the spending. Null when the next
// report does not have its start yet.
export function balanceGapOf(budget, next) {
  const start = Math.abs(actualOf(next, 'carried-over'));

  if (!start) {
    return null;
  }

  const left =
    actualOf(budget, 'income') -
    actualOf(budget, 'spending') +
    actualOf(budget, 'financing-in') -
    Math.abs(actualOf(budget, 'financing-out'));
  // The next report can be the one that is wrong: some have the start twice, or right only in the plan.
  const starts = [start, start / 2, Math.abs(next.get('carried-over').plan)].filter((amount) => amount > 0);

  return Math.min(...starts.map((amount) => Math.abs(left - amount))) / actualOf(budget, 'spending');
}

// Why the actual numbers of a report cannot be right, or null. `around` has the reports of the years next to it.
export function problemOf(budget, next, around) {
  const spending = actualOf(budget, 'spending');
  const isMissing = groupsOf(budget, 'spending', SPENDING, 'actual').some(
    ({ id, amount }) => id in LOWEST_SHARES && !(amount / spending > LOWEST_SHARES[id]),
  );

  if (isMissing || !(spending > 0) || !(actualOf(budget, 'income') > 0)) {
    return 'missing';
  }

  const gap = balanceGapOf(budget, next);

  if (gap !== null && gap > BALANCE_LIMIT) {
    return 'balance';
  }

  const isWrongTotal = ['income', 'spending'].some((id) => {
    const amount = actualOf(budget, id);
    const ofPlan = amount / budget.get(id).plan;
    const usual = medianOf(around.map((other) => actualOf(other, id)));

    return (
      usual !== null &&
      isFar(ofPlan) &&
      isFar(amount / usual) &&
      (ofPlan > IMPOSSIBLE_TOTAL || gap === null || gap > EXACT_BALANCE)
    );
  });

  return isWrongTotal ? 'total' : null;
}

// In a year with final reports, most of them fit the next year exactly.
export function isPreliminary(gaps) {
  const known = gaps.filter((gap) => gap !== null);

  return known.length > 0 && known.filter((gap) => gap <= EXACT_BALANCE).length < known.length / 2;
}
