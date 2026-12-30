// The human development index (IPM in Indonesian) of BPS, next to the spending per person. At build time.
import { medianOf } from './budget.js';
import { parseCsv } from './csv.js';

// data/hdi.csv has one row for each year, and a column for each region code. By year, then by code.
export const hdiFrom = (text) =>
  new Map(
    parseCsv(text).map(({ date, ...values }) => [
      Number(date),
      new Map(Object.entries(values).flatMap(([code, value]) => (value ? [[code, indexFrom(value)]] : []))),
    ]),
  );

function indexFrom(text) {
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(text)) {
    throw new Error(`Not an index in data/hdi.csv: "${text}"`);
  }

  return Number(text);
}

// The newest year with final budgets that also has the index of every region. BPS can start a year with a part of them.
export const hdiYearOf = (hdi, lastFullYear, codes) =>
  Math.max(
    ...[...hdi]
      .filter(([year, indexes]) => year <= lastFullYear && codes.every((code) => indexes.has(code)))
      .map(([year]) => year),
  );

// A dot for each region that has both numbers. `spendingOf` gives null for a report that is missing or looks wrong.
export const pointsOf = (regions, spendingOf, indexes) =>
  regions.flatMap((region) => {
    const spending = spendingOf(region);
    const index = indexes.get(region.code);

    return spending === null || index === undefined
      ? []
      : [{ ...region, perPerson: spending / region.population, index }];
  });

// The place of each value from low to high. Equal values get the middle of their places.
function placesOf(values) {
  const sorted = [...values].sort((a, b) => a - b);

  return values.map((value) => (sorted.indexOf(value) + sorted.lastIndexOf(value)) / 2);
}

// Spearman's rank correlation of two lists of numbers, from -1 to 1.
function rankCorrelation(first, second) {
  const [a, b] = [first, second].map((values) => {
    const places = placesOf(values);
    const middle = (places.length - 1) / 2;

    return places.map((place) => place - middle);
  });
  const sum = (x, y) => x.reduce((total, value, index) => total + value * y[index], 0);

  return sum(a, b) / Math.sqrt(sum(a, a) * sum(b, b));
}

// A weaker link than this one is no clear link.
const BORDER = 0.3;

// How two numbers of the points go together: 'higher' when more of one goes with more of the other, 'lower' when it
// goes with less, and 'none' when there is no clear link.
export function linkOf(points, one = 'perPerson', other = 'index') {
  const value = rankCorrelation(
    points.map((point) => point[one]),
    points.map((point) => point[other]),
  );

  if (value >= BORDER) {
    return 'higher';
  }

  return value <= -BORDER ? 'lower' : 'none';
}

// In hundredths, because the middle of 82.41 and 82.8 is a bit less than 82.605 for a computer.
const medianIndex = (points) => {
  const median = medianOf(points.map(({ index }) => Math.round(index * 100)));

  return median === null ? null : median / 100;
};

// The points in `count` groups of about the same size, from low to high spending per person.
export function groupsOf(points, count) {
  const sorted = [...points].sort((a, b) => a.perPerson - b.perPerson);
  const startOf = (group) => Math.round((group * sorted.length) / count);

  return Array.from({ length: count }, (_, group) => {
    const members = sorted.slice(startOf(group), startOf(group + 1));
    const medianOfType = (type) => medianIndex(members.filter((point) => point.type === type));

    return {
      from: members[0].perPerson,
      to: members.at(-1).perPerson,
      count: members.length,
      median: medianIndex(members),
      regencies: medianOfType('kabupaten'),
      cities: medianOfType('kota'),
    };
  });
}
