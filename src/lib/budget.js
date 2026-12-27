// The groups and shares that the pages show. They mean the same in every year, although the ministry changed its lines in
// 2016. Runs both at build time and in the browser.

// Where the money comes from. What is left of the total goes to `income-rest`.
export const INCOME = [
  { id: 'central', lines: ['central', 'balancing', 'autonomy'] },
  { id: 'taxes', lines: ['tax'] },
  { id: 'own', lines: ['fees', 'assets', 'own-other'] },
];
// What the money is for. What is left of the total goes to `spending-rest`.
export const SPENDING = [
  { id: 'staff', lines: ['staff', 'staff-indirect', 'staff-direct'] },
  { id: 'goods', lines: ['goods'] },
  { id: 'capital', lines: ['capital'] },
  { id: 'transfers', lines: ['shares', 'aid'] },
];

const amountOf = (budget, id, field) => budget.get(id)?.[field] ?? 0;

export function groupsOf(budget, total, groups, field) {
  const amounts = groups.map(({ id, lines }) => ({
    id,
    amount: lines.reduce((sum, line) => sum + amountOf(budget, line, field), 0),
  }));
  const rest = amountOf(budget, total, field) - amounts.reduce((sum, { amount }) => sum + amount, 0);

  // The parts of a big number can differ from it by less than a rupiah.
  return [...amounts, { id: `${total}-rest`, amount: Math.abs(rest) < 1 ? 0 : rest }];
}

const share = (part, whole) => (whole > 0 ? part / whole : null);

// The groups with their share of the total.
export const partsOf = (budget, total, groups, field) =>
  groupsOf(budget, total, groups, field).map(({ id, amount }) => ({
    id,
    amount,
    share: share(amount, amountOf(budget, total, field)),
  }));

// The numbers of one region in one year. `field` is `actual` for a year that is over, and `plan` for this year.
export function summarize(budget, field) {
  const income = amountOf(budget, 'income', field);
  const spending = amountOf(budget, 'spending', field);
  const [staff, , capital] = groupsOf(budget, 'spending', SPENDING, field);

  return {
    income,
    spending,
    staffShare: share(staff.amount, spending),
    capitalShare: share(capital.amount, spending),
    ownShare: share(amountOf(budget, 'own', field), income),
    planUsed: share(amountOf(budget, 'spending', 'actual'), amountOf(budget, 'spending', 'plan')),
  };
}

// The place of each value in a sorted list. Equal values share a place, and the next one skips it: 1, 2, 2, 4.
export const ranksOf = (sorted) => sorted.map((value) => sorted.indexOf(value) + 1);

export function medianOf(values) {
  const sorted = values.filter((value) => value !== null).sort((a, b) => a - b);
  const middle = sorted.length / 2;

  if (!sorted.length) {
    return null;
  }

  return Number.isInteger(middle) ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[Math.floor(middle)];
}
