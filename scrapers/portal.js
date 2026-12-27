// Asks the portal of the Ministry of Finance (DJPK) for its files.
const PORTAL = 'https://djpk.kemenkeu.go.id/portal/';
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
    const names = Object.values(list);

    return Array.isArray(list)
      ? !names.length
      : names.length > 0 && names.every((name) => name && typeof name === 'string');
  } catch {
    return false;
  }
}

export const isWorkbook = (text) => text.trimEnd().endsWith('</Workbook>');
export const isPage = (text) => text.includes('Keterangan:') && text.trimEnd().endsWith('</html>');

export async function request(path, isGood) {
  for (let attempt = 1; ; attempt += 1) {
    let status = 0;

    try {
      const response = await fetch(PORTAL + path, { signal: AbortSignal.timeout(TIMEOUT) });
      const text = await response.text();

      status = response.status;

      if (!response.ok || !isGood(text)) {
        throw new Error(`${response.status}, ${text.length} characters`);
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

// The file of a budget, or its page when the portal is known to have no file. Any other problem stops the run: a page
// must never replace exact numbers.
export async function requestBudget(year, province, region) {
  const query = `periode=12&tahun=${year}&provinsi=${province}&pemda=${region}`;

  try {
    return { type: 'xml', text: await request(`csv_apbd?type=apbd&${query}`, isWorkbook) };
  } catch (error) {
    if (error.status !== 500 || !BROKEN_PROVINCES.includes(province) || Number(year) > LAST_BROKEN_YEAR) {
      throw error;
    }

    return { type: 'html', text: await request(`data/apbd?${query}`, isPage) };
  }
}
