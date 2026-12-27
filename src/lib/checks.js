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
// Income and spending are never both this far above the plan, or a little less far and also far above other years. So
// everything is there twice.
const TWICE_THE_PLAN = 1.5;
const MAYBE_TWICE = 1.3;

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

// Why a plan looks wrong, or null. It must have the money for its spending, and must not leave any.
export function problemOfPlan(budget) {
  if (hasMissingPart(budget, 'plan')) {
    return 'missing';
  }

  return Math.abs(leftOf(budget, 'plan')) > BALANCE_LIMIT * amountOf(budget, 'spending', 'plan') ? 'plan' : null;
}

const ofPlanOf = (budget) => ['income', 'spending'].map((id) => amountOf(budget, id) / amountOf(budget, id, 'plan'));
const isAbove = (ratios, limit) => ratios.every((ratio) => ratio > limit);

// `around` has the good reports of the years next to it.
function hasWrongTotal(budget, next, around) {
  if (!around.length) {
    return false;
  }

  const ofPlan = ofPlanOf(budget);
  const ofUsual = ['income', 'spending'].map(
    (id) => amountOf(budget, id) / medianOf(around.map((other) => amountOf(other, id))),
  );
  const isFar = (ratio) => ratio < TOTAL_LIMITS[0] || ratio > TOTAL_LIMITS[1];
  const far = ofPlan.filter((ratio, index) => isFar(ratio) && isFar(ofUsual[index]));
  const gap = balanceGapOf(budget, next);

  return (
    (isAbove(ofPlan, MAYBE_TWICE) && isAbove(ofUsual, TOTAL_LIMITS[1])) ||
    far.some((ratio) => ratio > IMPOSSIBLE_TOTAL) ||
    (far.length > 0 && !(gap !== null && gap <= EXACT_BALANCE))
  );
}

// Why the actual numbers of a region look wrong, by year, or null. `budgets` has its budgets by year, and also the one
// after the last final year, for its start.
export function problemsOfActual(budgets, finalYears) {
  const years = finalYears.filter((year) => budgets.has(year));
  // The plan is enough to see this, so it comes first: the start of such a report says nothing about the year before.
  const twice = new Set(years.filter((year) => isAbove(ofPlanOf(budgets.get(year)), TWICE_THE_PLAN)));
  const nextOf = (year) => (twice.has(year + 1) ? null : budgets.get(year + 1));
  const problems = new Map(
    years.map((year) => {
      const budget = budgets.get(year);

      if (hasMissingPart(budget, 'actual')) {
        return [year, 'missing'];
      }

      if (twice.has(year)) {
        return [year, 'total'];
      }

      return [year, balanceGapOf(budget, nextOf(year)) > BALANCE_LIMIT ? 'balance' : null];
    }),
  );
  // Only the reports without another problem say what is usual, so this comes after all of them.
  const wrongTotals = years.filter((year) => {
    const around = [year - 2, year - 1, year + 1, year + 2].filter((item) => problems.get(item) === null);

    return (
      problems.get(year) === null &&
      hasWrongTotal(
        budgets.get(year),
        nextOf(year),
        around.map((item) => budgets.get(item)),
      )
    );
  });

  for (const year of wrongTotals) {
    problems.set(year, 'total');
  }

  return problems;
}

// In a year with final reports, most of them fit the next year exactly.
export function isPreliminary(gaps) {
  const known = gaps.filter((gap) => gap !== null);

  return known.length > 0 && known.filter((gap) => gap <= EXACT_BALANCE).length < known.length / 2;
}
