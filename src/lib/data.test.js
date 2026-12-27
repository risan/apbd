// The numbers in `data/`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { doorJson, yearJson } from './api.js';
import { ranksOf } from './budget.js';
import { budgetOf, isProvince, LAST_FULL_YEAR, lastFullYear, regions, summaryOf, years } from './data.js';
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

test('the years have no holes, and the last full one has every region', () => {
  assert.deepEqual(
    years,
    years.map((_, index) => 2011 + index),
  );
  assert.deepEqual(
    regions.filter(({ code }) => !budgetOf(code, LAST_FULL_YEAR)).map(({ name }) => name),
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

test('the JSON of a year has the numbers of the source', () => {
  for (const [year, field] of [
    [2016, 'actual'],
    [years.at(-1), years.at(-1) > LAST_FULL_YEAR ? 'plan' : 'actual'],
  ]) {
    const json = yearJson(year);
    const bandung = json.regions['32.04'];
    const spending = budgetOf('32.04', year).get('spending')[field];

    assert.equal(json.numbers, field);
    assert.equal(bandung.spending, spending);
    assert.equal(bandung.staff_share, budgetOf('32.04', year).get('staff')[field] / spending);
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

test('a report with almost no staff pay is not complete', () => {
  assert.ok(budgetOf('16.01', 2015).get('spending').actual > 0);
  assert.equal(summaryOf('16.01', 2015), null);
  assert.equal(yearJson(2015).regions['16.01'], null);
});

test('Wilayah ID gets ready texts in both languages, for every region', () => {
  const door = doorJson(regions.find(({ code }) => code === '32.04'));

  assert.equal(door.url.en, 'https://apbd.risanb.com/en/daerah/kab-bandung/');
  assert.equal(door.figures.length, 4);
  assert.match(door.figures[0].value.id, /^Rp[\d,.]+ (triliun|miliar)$/);
  assert.match(door.figures[0].value.en, /^Rp[\d,.]+ (trillion|billion)$/);
  assert.match(door.figures[1].value.id, /^\d+%$/);

  for (const region of regions) {
    assert.ok(!JSON.stringify(doorJson(region)).includes('–'), region.name);
  }
});
