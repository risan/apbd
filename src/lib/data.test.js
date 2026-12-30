// The numbers in `data/`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { doorJson, doorRegions, yearJson } from './api.js';
import { ranksOf } from './budget.js';
import {
  budgetOf,
  checkedReports,
  doubtful,
  isPreliminaryYear,
  isProvince,
  LAST_FULL_YEAR,
  lastFullYear,
  newestYearOf,
  regions,
  summaryOf,
  typicalOf,
  years,
} from './data.js';
import { formatRupiah, formatShare } from './format.js';
import { localizeHref } from './i18n.js';

test('every region has its own address, in both languages', () => {
  assert.equal(regions.length, 546);
  assert.equal(new Set(regions.map(({ slug }) => slug)).size, 546);

  for (const { slug } of regions) {
    assert.equal(localizeHref(`/daerah/${slug}/`, 'en'), `/en/daerah/${slug}/`);
  }
});

test('every region with a budget is on the map', () => {
  for (const [file, isLevel] of [
    ['provinces', ({ code }) => !code.includes('.')],
    ['regencies', ({ code }) => code.includes('.')],
  ]) {
    const topology = JSON.parse(readFileSync(`data/borders/${file}.json`, 'utf8'));
    const shapes = new Set(topology.objects[file].geometries.map(({ properties }) => properties.code));

    assert.deepEqual(
      regions.filter((region) => isLevel(region) && !shapes.has(region.code)),
      [],
    );
  }
});

test('the years have no holes', () => {
  assert.deepEqual(
    years,
    years.map((_, index) => 2011 + index),
  );
});

// The numbers that the regions published themselves, in reports to their councils: README.md has the links.
test('our numbers are those of the regions', () => {
  for (const [code, year, id, billions] of [
    ['31', 2025, 'income', 80_030],
    ['31', 2025, 'own', 51_220],
    ['31', 2025, 'spending', 76_100],
    ['31', 2025, 'capital', 13_150],
    ['35.78', 2025, 'income', 10_634],
    ['35.78', 2025, 'spending', 10_550],
    ['32.73', 2025, 'own', 3_790],
    ['32.73', 2025, 'spending', 7_490],
    ['71.06', 2024, 'income', 1_078.6],
    ['71.06', 2024, 'spending', 1_103.9],
  ]) {
    const { actual } = budgetOf(code, year).get(id);

    assert.ok(Math.abs(actual / 1e9 / billions - 1) < 0.01, `${code} ${year} ${id}: ${actual / 1e9}`);
  }
});

test('a report that looks wrong is nowhere on the site', () => {
  const used = doubtful.filter(({ year, numbers }) => numbers === (year > LAST_FULL_YEAR ? 'plan' : 'actual'));

  assert.ok(used.length > 0);

  for (const { code, year, problem } of used) {
    const json = yearJson(year);

    assert.equal(summaryOf(code, year), null, `${code} ${year}`);
    assert.equal(json.regions[code], null);
    assert.equal(json.doubtful[code], problem);
    assert.notEqual(newestYearOf(code), year);
  }
});

// If this fails, the portal has many new problems, or the checks do.
test('almost all reports pass the checks, and few years are preliminary', () => {
  assert.ok(doubtful.length < checkedReports * 0.05, `${doubtful.length} of ${checkedReports}`);
  assert.ok(
    doubtful.filter(({ year, numbers }) => year === LAST_FULL_YEAR && numbers === 'actual').length <
      regions.length * 0.1,
  );
  assert.ok(years.filter(isPreliminaryYear).length <= 2, String(years.filter(isPreliminaryYear)));
});

test('the shares are possible', () => {
  for (const year of years) {
    for (const { code, name } of regions) {
      const summary = summaryOf(code, year);

      for (const field of ['staffShare', 'capitalShare', 'ownShare']) {
        const value = summary?.[field] ?? 0;

        assert.ok(value >= 0 && value <= 1, `${name} ${year} ${field} ${value}`);
      }
    }
  }
});

// In a new year, only some regions have a budget.
test('the JSON of a year has the numbers of the source', () => {
  for (const year of [2016, LAST_FULL_YEAR, years.at(-1)]) {
    const json = yearJson(year);
    const field = year > LAST_FULL_YEAR ? 'plan' : 'actual';

    assert.equal(json.numbers, field);

    for (const { code, name } of regions.filter((region) => json.regions[region.code])) {
      const lines = budgetOf(code, year);
      const spending = lines.get('spending')[field];

      assert.equal(json.regions[code].spending, spending, name);
      assert.equal(json.regions[code].staff_share, lines.get('staff')[field] / spending, name);
    }
  }
});

test('a year is final from October of the next one', () => {
  assert.equal(lastFullYear('2026-09-30'), 2024);
  assert.equal(lastFullYear('2026-10-01'), 2025);
});

// The list ranks the numbers of the JSON, and the page of a region ranks the summaries.
test('the list and the page of a region give it the same rank', () => {
  const cities = regions.filter((region) => !isProvince(region));
  const json = yearJson(LAST_FULL_YEAR).regions;

  for (const [short, long] of [
    ['staff_share', 'staffShare'],
    ['own_share', 'ownShare'],
    ['capital_share', 'capitalShare'],
  ]) {
    const known = cities.filter(({ code }) => json[code]);
    const sorted = known.map(({ code }) => json[code][short]).sort((a, b) => b - a);
    const ranks = ranksOf(sorted);

    for (const { code, name } of known) {
      const mine = summaryOf(code, LAST_FULL_YEAR)[long];
      const higher = known.filter((other) => summaryOf(other.code, LAST_FULL_YEAR)[long] > mine).length;

      assert.equal(ranks[sorted.indexOf(json[code][short])], higher + 1, `${name} ${short}`);
    }
  }
});

// Wilayah ID refuses a file without one of these.
test('Wilayah ID gets a whole file for every region, about its newest final year', () => {
  assert.deepEqual(
    doorRegions,
    regions.filter(({ code }) => years.some((year) => year <= LAST_FULL_YEAR && summaryOf(code, year))),
  );

  for (const region of doorRegions) {
    const { code, url, note, figures } = doorJson(region);
    const year = newestYearOf(region.code);
    const { spending, staffShare, capitalShare, ownShare } = summaryOf(region.code, year);

    assert.equal(code, region.code);
    assert.deepEqual(url, {
      id: `https://apbd.datatins.com/daerah/${region.slug}/`,
      en: `https://apbd.datatins.com/en/daerah/${region.slug}/`,
    });
    assert.deepEqual(
      note,
      isPreliminaryYear(year)
        ? { id: `Realisasi sementara ${year}`, en: `Preliminary numbers of ${year}` }
        : { id: `Realisasi ${year}`, en: `Actual numbers of ${year}` },
    );
    assert.deepEqual(
      figures.map(({ label }) => label.id),
      ['Belanja', 'Belanja pegawai', 'Belanja modal', 'Pendapatan sendiri'],
    );
    assert.deepEqual(
      figures.map(({ label }) => label.en),
      ['Spending', 'Staff pay', 'Investment', 'Own income'],
    );

    for (const locale of ['id', 'en']) {
      assert.deepEqual(
        figures.map(({ value }) => value[locale]),
        [
          formatRupiah(spending, locale),
          ...[staffShare, capitalShare, ownShare].map((share) => formatShare(share, locale)),
        ],
        region.name,
      );
    }
  }
});

test('what is usual comes only from good reports of the same level and year', () => {
  // The lines of staff pay, before and after 2016, written out on purpose.
  const STAFF = ['staff', 'staff-indirect', 'staff-direct'];

  for (const [year, field] of [
    [2014, 'actual'],
    [LAST_FULL_YEAR, 'actual'],
    [LAST_FULL_YEAR + 1, 'plan'],
  ]) {
    for (const level of ['kota', 'provinsi']) {
      const shares = regions
        .filter(({ code }) => code.includes('.') === (level === 'kota') && summaryOf(code, year))
        .map(({ code }) => {
          const budget = budgetOf(code, year);

          return STAFF.reduce((sum, line) => sum + (budget.get(line)?.[field] ?? 0), 0) / budget.get('spending')[field];
        })
        .sort((a, b) => a - b);
      const { length } = shares;
      const middle = (shares[Math.floor((length - 1) / 2)] + shares[Math.floor(length / 2)]) / 2;

      assert.ok(length > 20);
      assert.ok(Math.abs(typicalOf(level, year).parts.staff - middle) < 1e-12, `${level} ${year}`);
    }
  }
});
