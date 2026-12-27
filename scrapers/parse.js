import { WRONG_LINES, accountsOf, isOldFormat } from '../src/lib/accounts.js';
import { isEmptyPage } from './portal.js';

// Every budget has these lines.
const REQUIRED = ['income', 'spending'];
const HEADER = ['Akun', 'Anggaran', 'Realisasi', 'Persentase'];
const CELL = /<Data[^>]*>(.*?)<\/Data>/gs;
const PAGE_ROW = '<tr class="text-left"';
const NUMBER = /^-?\d+(\.\d+)?(E[+-]?\d+)?$/;
const PERCENTAGE = /^-?\d+(,\d+)*(\.\d+)?$/;

const countOf = (text, part) => text.split(part).length - 1;

export function readFile(xml) {
  const rows = [...xml.matchAll(/<Row>(.*?)<\/Row>/gs)].map(([, row]) =>
    [...row.matchAll(CELL)].map(([, text]) => text.trim()),
  );

  if (!rows.length || rows.length !== countOf(xml, '<Row')) {
    throw new Error(`The file has ${countOf(xml, '<Row')} rows, and ${rows.length} are readable`);
  }

  return rows;
}

// The page of a budget has the same lines in billions, with two decimals: "1.525,34 M" is 1,525,340,000,000.
export function readPage(html) {
  if (isEmptyPage(html) && !html.includes(PAGE_ROW)) {
    return [HEADER];
  }

  const rows = [...html.matchAll(/<tr class="text-left"(.*?)<tr\/>/gs)].map(([, row]) =>
    [...row.matchAll(/<td[^>]*>([^<]*)<\/td>/g)]
      .map(([, text]) => text.trim())
      .slice(1)
      .map((text) =>
        /^-?[\d.]+,\d\d M$/.test(text)
          ? String(Math.round(Number(text.slice(0, -2).replaceAll('.', '').replace(',', '.')) * 1e9))
          : text,
      ),
  );

  if (!rows.length || rows.length !== countOf(html, PAGE_ROW)) {
    throw new Error(`The page has ${countOf(html, PAGE_ROW)} rows, and ${rows.length} are readable`);
  }

  return [HEADER, ...rows];
}

// Returns account id -> { plan, actual } in rupiah. An empty map means that the ministry has no budget of this region.
export function readBudget([header, ...rows], year) {
  if (String(header) !== String(HEADER)) {
    throw new Error(`Unexpected columns: ${header}`);
  }

  const accounts = accountsOf(year);
  const found = new Map();
  let previous = null;

  for (const row of rows) {
    const [name, plan, actual, percentage] = row;
    const value = { plan: Number(plan), actual: Number(actual) };

    const isRight =
      row.length === HEADER.length &&
      NUMBER.test(plan) &&
      NUMBER.test(actual) &&
      PERCENTAGE.test(percentage) &&
      Number.isFinite(value.plan) &&
      Number.isFinite(value.actual);

    if (!isRight) {
      throw new Error(`Not a name and three numbers: ${row.join(' | ')}`);
    }

    if (WRONG_LINES.includes(name)) {
      continue;
    }

    // Since 2016 some lines are there twice: a group, and the only line in it.
    if (previous?.repeats.includes(name)) {
      const same = found.get(previous.id);

      if (same.plan !== value.plan || same.actual !== value.actual) {
        throw new Error(`${name} is there twice, with other numbers`);
      }

      previous = null;
      continue;
    }

    const account = accounts.find((item) => !found.has(item.id) && [item.name, ...item.repeats].includes(name));

    if (!account) {
      throw new Error(`Unknown line: ${name}`);
    }

    found.set(account.id, value);
    previous = account;
  }

  const missing = accounts.filter(
    ({ id, parent }) =>
      (REQUIRED.includes(id) && found.size && !found.has(id)) || (found.has(id) && parent && !found.has(parent)),
  );

  if (missing.length) {
    throw new Error(`A total is missing, see ${missing.map(({ id }) => id).join(', ')}`);
  }

  // Until 2015 what goes out has a minus.
  if (isOldFormat(year)) {
    for (const { id, parent } of accounts) {
      if ((id === 'financing-out' || parent === 'financing-out') && found.has(id)) {
        const { plan, actual } = found.get(id);

        found.set(id, { plan: 0 - plan, actual: 0 - actual });
      }
    }
  }

  return found;
}

// The lines whose parts do not add up to them, with the difference in rupiah.
export function findGaps(budget, year, tolerance = 1000) {
  const accounts = accountsOf(year);
  const gaps = [];

  for (const { id } of accounts) {
    const parts = accounts.filter(({ parent }) => parent === id);

    if (!parts.length || !budget.has(id)) {
      continue;
    }

    for (const field of ['plan', 'actual']) {
      const sum = parts.reduce((total, part) => total + (budget.get(part.id)?.[field] ?? 0), 0);
      const gap = budget.get(id)[field] - sum;

      if (Math.abs(gap) > tolerance) {
        gaps.push({ id, field, gap });
      }
    }
  }

  return gaps;
}

// The lines where all regions together differ from the national total of the ministry. That total is exact, so only
// budgets with rounded numbers make a difference.
export function compareWithNational(budgets, national, year, tolerance) {
  const differences = [];

  for (const { id } of accountsOf(year)) {
    for (const field of ['plan', 'actual']) {
      const ours = budgets.reduce((sum, budget) => sum + (budget.get(id)?.[field] ?? 0), 0);
      const theirs = national.get(id)?.[field] ?? 0;

      if (Math.abs(ours - theirs) > tolerance) {
        differences.push(`${id}.${field}: ours ${ours}, theirs ${theirs}`);
      }
    }
  }

  return differences;
}

// The regions that had a plan or real spending in the saved numbers, and have none now.
export const lostFrom = (saved, budgets) => [
  ...new Set(
    saved
      .filter(({ account }) => account === 'spending')
      .filter(({ code, plan, actual }) => {
        const now = budgets.get(code)?.get('spending');

        return (Number(plan) > 0 && !(now?.plan > 0)) || (Number(actual) > 0 && !(now?.actual > 0));
      })
      .map(({ code }) => code),
  ),
];
