// The names of the groups of a budget, each with a short explanation, at build time.
import * as m from '../paraglide/messages.js';

export const incomeTexts = () => ({
  central: [m.group_central(), m.hint_central()],
  taxes: [m.group_taxes(), m.hint_taxes()],
  own: [m.group_own(), m.hint_own()],
  'income-rest': [m.group_rest(), m.hint_income_rest()],
});

export const spendingTexts = () => ({
  staff: [m.group_staff(), m.hint_staff()],
  goods: [m.group_goods(), m.hint_goods()],
  capital: [m.group_capital(), m.hint_capital()],
  transfers: [m.group_transfers(), m.hint_transfers()],
  'spending-rest': [m.group_rest(), m.hint_spending_rest()],
});
