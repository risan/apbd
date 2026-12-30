// The JSON files, at build time. The map uses the file of a year too.
import { FIRST_YEAR_PER_PERSON } from './measures.js';
import {
  budgetOf,
  DATE,
  doubtful,
  fieldOf,
  isPreliminaryYear,
  newestYearOf,
  problemOf,
  regions,
  summaryOf,
  years,
} from './data.js';
import { formatRupiah, formatShare } from './format.js';
import { LOCALES, localizeHref } from './i18n.js';
import * as m from '../paraglide/messages.js';

// Not rounded: a rounded share can get another rank or another colour on the map.
function numbersOf(region, year) {
  const summary = summaryOf(region.code, year);

  return (
    summary && {
      income: summary.income,
      spending: summary.spending,
      staff_share: summary.staffShare,
      own_share: summary.ownShare,
      capital_share: summary.capitalShare,
      spending_per_person: year >= FIRST_YEAR_PER_PERSON ? summary.spending / region.population : null,
    }
  );
}

export const yearJson = (year) => ({
  year,
  numbers: fieldOf(year),
  preliminary: isPreliminaryYear(year),
  updated: DATE,
  regions: Object.fromEntries(regions.map((region) => [region.code, numbersOf(region, year)])),
  doubtful: Object.fromEntries(
    doubtful
      .filter((item) => item.year === year && item.numbers === fieldOf(year))
      .map(({ code, problem }) => [code, problem]),
  ),
});

export const regionJson = (region) => ({
  code: region.code,
  name: region.name,
  type: region.type,
  province: region.province,
  population: region.population,
  updated: DATE,
  years: Object.fromEntries(
    years.map((year) => {
      const budget = budgetOf(region.code, year);

      return [
        year,
        budget && {
          numbers: fieldOf(year),
          preliminary: isPreliminaryYear(year),
          doubtful: problemOf(region.code, year),
          plan_doubtful: problemOf(region.code, year, 'plan'),
          ...numbersOf(region, year),
          lines: Object.fromEntries(budget),
        },
      ];
    }),
  ),
});

const ORIGIN = 'https://apbd.datatins.com';
const inEach = (textOf) => Object.fromEntries(LOCALES.map((locale) => [locale, textOf(locale)]));

// What Wilayah ID shows on its page of this region. All sites that it opens have this form, with ready texts, so that it
// needs to know nothing about budgets. A region without final numbers has no file, and Wilayah ID then has only a link.
export const doorRegions = regions.filter(({ code }) => newestYearOf(code));

export function doorJson(region) {
  const year = newestYearOf(region.code);
  const summary = summaryOf(region.code, year);
  const shares = [
    [m.measure_staff, summary.staffShare],
    [m.measure_capital, summary.capitalShare],
    [m.measure_own, summary.ownShare],
  ];

  return {
    code: region.code,
    url: inEach((locale) => ORIGIN + localizeHref(`/daerah/${region.slug}/`, locale)),
    note: inEach((locale) =>
      isPreliminaryYear(year) ? m.door_note_preliminary({ year }, { locale }) : m.door_note({ year }, { locale }),
    ),
    figures: [
      {
        label: inEach((locale) => m.spending({}, { locale })),
        value: inEach((locale) => formatRupiah(summary.spending, locale)),
      },
      ...shares.map(([label, share]) => ({
        label: inEach((locale) => label({}, { locale })),
        value: inEach((locale) => formatShare(share, locale)),
      })),
    ],
  };
}
