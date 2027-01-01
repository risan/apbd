// Asks the portal of the Ministry of Finance (DJPK) for its files.
import './browser.js';

const PORTAL = 'https://djpk.kemenkeu.go.id/portal/';
// The code of all provinces, or of all regions.
export const ALL = '--';
const ATTEMPTS = 5;
const BROKEN_ATTEMPTS = 2;
const TIMEOUT = 30_000;
// Some regions of the old provinces Papua Barat and Papua moved to a new province in 2022. The portal has the page of
// their budgets until then, with rounded numbers, but it cannot make the file.
const BROKEN_PROVINCES = ['26', '32'];
const LAST_BROKEN_YEAR = 2022;

const sleep = (time) => new Promise((resolve) => setTimeout(resolve, time));

// The names of the regions by code. A year without budgets has an empty list, `[]`.
export function isList(text) {
  try {
    const list = JSON.parse(text);

    if (Array.isArray(list)) {
      return !list.length;
    }

    const entries = Object.entries(list);

    return (
      typeof list === 'object' &&
      entries.length > 0 &&
      entries.every(([code, name]) => /^(\d\d|--)$/.test(code) && typeof name === 'string' && name.trim() !== '')
    );
  } catch {
    return false;
  }
}

export const isWorkbook = (text) => text.trimEnd().endsWith('</Workbook>');
export const isPage = (text) => text.includes('Keterangan:') && text.trimEnd().endsWith('</html>');
// The page has this notice in the place of the table when there is no budget, as for a regency before it was founded. A
// portal in trouble can show it too, so `build.js` must find the national total without this region.
export const PAGE_ROW = '<tr class="text-left"';
export const isEmptyPage = (text) =>
  isPage(text) && text.includes('Dataset dapat diunduh dalam format excel') && !text.includes(PAGE_ROW);
// The portal can fail after it sent the first line of a file. The status is 200 then, and the error is in the file.
const isBroken = (text) => text.includes('<title>Server Error</title>');

export async function request(path, isGood) {
  for (let attempt = 1; ; attempt += 1) {
    let status = 0;

    try {
      const response = await fetch(PORTAL + path, { signal: AbortSignal.timeout(TIMEOUT) });
      const text = await response.text();

      status = isBroken(text) ? 500 : response.status;

      if (!response.ok || !isGood(text)) {
        throw new Error(`${status}, ${text.length} characters`);
      }

      return text;
    } catch (error) {
      if (attempt >= (status === 500 ? BROKEN_ATTEMPTS : ATTEMPTS)) {
        throw Object.assign(new Error(`${path}: ${error.message}`, { cause: error }), { status });
      }

      await sleep(2000 * 2 ** attempt);
    }
  }
}

// The file of a budget. When the portal cannot make it, the page can say that there is no budget, or have the budget of
// a region that is known to have no file. Any other problem stops the run: a page must never replace exact numbers.
export const isAllowedPage = (text, province, year) =>
  isEmptyPage(text) || (isPage(text) && BROKEN_PROVINCES.includes(province) && Number(year) <= LAST_BROKEN_YEAR);

export async function requestBudget(year, province, region) {
  const query = `periode=12&tahun=${year}&provinsi=${province}&pemda=${region}`;

  try {
    return { type: 'xml', text: await request(`csv_apbd?type=apbd&${query}`, isWorkbook) };
  } catch (error) {
    if (error.status !== 500 || province === ALL) {
      throw error;
    }

    const text = await request(`data/apbd?${query}`, isPage);

    if (!isAllowedPage(text, province, year)) {
      throw error;
    }

    return { type: 'html', text };
  }
}
