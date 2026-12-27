// The numbers in `data/`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { yearJson } from './api.js';
import { budgetOf, LAST_FULL_YEAR, regions, summaryOf, years } from './data.js';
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
    regions.filter(({ code }) => !summaryOf(code, LAST_FULL_YEAR)).map(({ name }) => name),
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
  const bandung = yearJson(2025).regions['32.04'];

  assert.equal(bandung.spending, budgetOf('32.04', 2025).get('spending').actual);
  assert.equal(bandung.staff_share, 0.3744);
});

test('a report with almost no staff pay is not complete', () => {
  assert.ok(budgetOf('16.01', 2015).get('spending').actual > 0);
  assert.equal(summaryOf('16.01', 2015), null);
  assert.equal(yearJson(2015).regions['16.01'], null);
});
