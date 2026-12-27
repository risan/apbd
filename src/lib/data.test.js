// The numbers in `data/`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { doorJson, doorRegions, yearJson } from './api.js';
import { ranksOf } from './budget.js';
import { budgetOf, isProvince, LAST_FULL_YEAR, lastFullYear, newestYearOf, regions, summaryOf, years } from './data.js';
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

test('the years have no holes, and 2025 has every region', () => {
  assert.deepEqual(
    years,
    years.map((_, index) => 2011 + index),
  );
  assert.deepEqual(
    regions.filter(({ code }) => !summaryOf(code, 2025)).map(({ name }) => name),
    [],
  );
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

test('a year is final from April of the next one', () => {
  assert.equal(lastFullYear('2026-03-31'), 2024);
  assert.equal(lastFullYear('2026-04-01'), 2025);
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

test('a report with almost no staff pay, or with nothing else, is not complete', () => {
  for (const [code, year] of [
    ['16.01', 2015],
    ['53.07', 2014],
  ]) {
    assert.ok(budgetOf(code, year).get('spending').actual > 0);
    assert.equal(summaryOf(code, year), null);
    assert.equal(yearJson(year).regions[code], null);
  }
});

// Wilayah ID refuses a file without one of these.
test('Wilayah ID gets a whole file for every region, about its newest final year', () => {
  assert.equal(doorRegions.length, regions.length);

  for (const region of doorRegions) {
    const { code, url, note, figures } = doorJson(region);
    const year = newestYearOf(region.code);
    const { spending, staffShare, capitalShare, ownShare } = summaryOf(region.code, year);

    assert.equal(code, region.code);
    assert.deepEqual(url, {
      id: `https://apbd.risanb.com/daerah/${region.slug}/`,
      en: `https://apbd.risanb.com/en/daerah/${region.slug}/`,
    });
    assert.deepEqual(note, { id: `Realisasi ${year}`, en: `Actual numbers of ${year}` });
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
