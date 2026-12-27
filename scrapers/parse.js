import { WRONG_LINES, accountsOf, isOldFormat } from '../src/lib/accounts.js';

const HEADER = ['Akun', 'Anggaran', 'Realisasi', 'Persentase'];
const CELL = /<Data[^>]*>(.*?)<\/Data>/gs;

export const readFile = (xml) =>
  [...xml.matchAll(/<Row>(.*?)<\/Row>/gs)].map(([, row]) => [...row.matchAll(CELL)].map(([, text]) => text.trim()));

// The page of a budget has the same lines in billions, with two decimals: "1.525,34 M" is 1,525,340,000,000.
export const readPage = (html) => [
  HEADER,
  ...[...html.matchAll(/<tr class="text-left"(.*?)<tr\/>/gs)].map(([, row]) =>
    [...row.matchAll(/<td[^>]*>([^<]*)<\/td>/g)]
      .map(([, text]) => text.trim())
      .slice(1)
      .map((text) =>
        /^-?[\d.]+,\d\d M$/.test(text)
          ? String(Math.round(Number(text.slice(0, -2).replaceAll('.', '').replace(',', '.')) * 1e9))
          : text,
      ),
  ),
];

// Returns account id -> { plan, actual } in rupiah. An empty map means that the ministry has no budget of this region.
export function readBudget([header, ...rows], year) {
  if (String(header) !== String(HEADER)) {
    throw new Error(`Unexpected columns: ${header}`);
  }

  const accounts = accountsOf(year);
  const found = new Map();
  let previous = null;

  for (const [name, plan, actual] of rows) {
    const value = { plan: Number(plan), actual: Number(actual) };

    if (![value.plan, value.actual].every(Number.isFinite)) {
      throw new Error(`${name} is not a number: ${plan}, ${actual}`);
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
