import { intlLocale } from './i18n.js';

export const formatDate = (isoDate, locale) =>
  new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${isoDate}T00:00:00Z`),
  );

export const formatNumber = (value, locale) => new Intl.NumberFormat(intlLocale(locale)).format(value);

const digits = (value, locale) =>
  new Intl.NumberFormat(intlLocale(locale), { minimumSignificantDigits: 3, maximumSignificantDigits: 3 }).format(value);
const UNITS = [
  [1e12, { id: 'triliun', en: 'trillion' }],
  [1e9, { id: 'miliar', en: 'billion' }],
  [1e6, { id: 'juta', en: 'million' }],
];

// 6961435964181 is "Rp6,96 triliun" in Indonesian.
export function formatRupiah(value, locale) {
  // An amount that is not known is a dash, like a share.
  if (value === null || value === undefined) {
    return '–';
  }

  const sign = value < 0 ? '-' : '';
  const amount = Math.abs(value);
  // 999.9 billion becomes 1 trillion, not 1,000 billion.
  const [size, names] = UNITS.find(([unit]) => Number(amount.toPrecision(3)) >= unit) ?? [1, null];

  return names
    ? `${sign}Rp${digits(amount / size, locale)} ${names[locale]}`
    : `${sign}Rp${formatNumber(Math.round(amount), locale)}`;
}

// Without a digit after the comma. A share that is not known is a dash.
export const formatShare = (value, locale) =>
  value === null
    ? '–'
    : new Intl.NumberFormat(intlLocale(locale), { style: 'percent', maximumFractionDigits: 0 }).format(value);

// A published total with all its digits: Rp60,57 triliun, and not Rp60,6 triliun.
export function formatTrillions(value, locale) {
  if (value === null || value === undefined) {
    return '–';
  }

  const [[size, names]] = UNITS;
  const number = new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 6 }).format(value / size);

  return `Rp${number} ${names[locale]}`;
}

// A growth has a plus. A change that is not known is a dash.
export const formatChange = (value, locale) =>
  value === null
    ? '–'
    : new Intl.NumberFormat(intlLocale(locale), {
        style: 'percent',
        maximumFractionDigits: 0,
        signDisplay: 'exceptZero',
      }).format(value);

// An index of BPS, such as the IPM, with its two decimals: "84,20" in Indonesian.
export const formatIndex = (value, locale) =>
  value === null
    ? '–'
    : new Intl.NumberFormat(intlLocale(locale), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);

// 3,000,000 is "3 jt" in Indonesian.
export const formatShort = (value, locale) =>
  new Intl.NumberFormat(intlLocale(locale), { notation: 'compact', maximumFractionDigits: 1 }).format(value);

export const formatBytes = (bytes) =>
  bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KiB` : `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
