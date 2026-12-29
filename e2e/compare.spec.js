import {
  doubtful,
  isPreliminaryYear,
  isProvince,
  LAST_FULL_YEAR,
  newestYearOf,
  regions,
  typicalOf,
  years,
} from '../src/lib/data.js';
import { checkSelect, choose, expect, PHONE, test } from './fixtures.js';

const COMPARE = '/daerah/bandingkan/';
const BANDUNG = '32.73';

async function open(page, path) {
  await page.goto(path);
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
}

async function search(page, id, name) {
  await page.locator(id).fill(name);

  await expect(page.getByRole('option').filter({ hasNotText: name })).toHaveCount(0);
  await page.getByRole('option', { name, exact: true }).click();
}

const percent = (share, locale = 'id-ID') =>
  new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(share);

test('a reader compares two regions, and the address keeps them', async ({ page, request }) => {
  const [one, other] = await Promise.all(
    ['32.73', '12.71'].map(async (code) => (await request.get(`/api/regions/${code}.json`)).json()),
  );

  await open(page, '/daerah/kota-bandung/');
  await page.getByRole('link', { name: 'Bandingkan dengan daerah lain' }).click();
  await expect(page).toHaveURL(new RegExp(`${COMPARE}`));
  await expect(page.locator('#first')).toHaveValue('Kota Bandung');
  await expect(page.locator('#second')).toHaveValue('Kota Surabaya');

  await search(page, '#second', 'Kota Medan');
  await expect(page).toHaveURL(`${COMPARE}?dengan=12.71`);
  await choose(page.getByLabel('Tahun'), '2024');
  await expect(page).toHaveURL(`${COMPARE}?dengan=12.71&tahun=2024`);

  // The same numbers as in the files of the regions.
  const shares = [one, other].map(({ years: all }) => percent(all[2024].staff_share));
  const staff = page.getByRole('row').filter({ hasText: 'Gaji dan tunjangan' }).getByRole('cell');

  await expect(staff.nth(0)).toContainText(shares[0]);
  await expect(staff.nth(1)).toContainText(shares[1]);
  await expect(page.getByRole('status')).toContainText(
    `Pada 2024, belanja pegawai adalah ${shares[0]} dari belanja Kota Bandung dan ${shares[1]} dari belanja Kota Medan.`,
  );

  const difference = other.years[2024].spending_per_person / one.years[2024].spending_per_person - 1;

  await expect(page.getByRole('status')).toContainText(
    `Belanja Kota Medan per penduduk sekitar ${percent(Math.abs(difference))} lebih ${difference > 0 ? 'besar' : 'kecil'}.`,
  );
  await expect(staff.nth(2)).toHaveText(percent(typicalOf('kota', 2024).parts.staff));

  await search(page, '#second', 'Kota Bandung');
  await expect(page.getByRole('status')).toHaveText('Pilih dua daerah yang berbeda.');
  await expect(page.getByRole('table')).toHaveCount(0);
});

test('provinces are compared with provinces, and a link opens the same view', async ({ page }) => {
  await open(page, `/en${COMPARE}?tingkat=provinsi&daerah=31&dengan=51&tahun=2024`);
  await expect(page.locator('#first')).toHaveValue('DKI Jakarta');
  await expect(page.locator('#second')).toHaveValue('Bali');
  await expect(page.getByLabel('Year')).toHaveText('2024');
  await expect(page.locator('.notice')).toContainText('no budget of their own');

  await page.getByRole('button', { name: 'Cities and regencies' }).click();
  await expect(page.locator('#first')).toHaveValue('Kota Bandung');
  await expect(page.locator('.notice')).toHaveCount(0);
});

test('a year without good numbers is not compared, and the page says so', async ({ page }) => {
  const report = doubtful.find(
    ({ code, year, numbers }) =>
      year === LAST_FULL_YEAR && numbers === 'actual' && newestYearOf(code) && code !== BANDUNG,
  );

  test.skip(!report, 'All reports of the last year look right.');

  const region = regions.find(({ code }) => code === report.code);
  const { name } = region;
  const level = isProvince(region) ? 'tingkat=provinsi&' : '';

  await open(page, `${COMPARE}?${level}dengan=${report.code}&tahun=${LAST_FULL_YEAR}`);
  await expect(page.locator('.notice').first()).toContainText(
    `Tidak ada angka ${LAST_FULL_YEAR} yang layak dipakai untuk ${name}`,
  );
  await page.locator('#year').click();
  await expect(page.getByRole('option', { name: String(LAST_FULL_YEAR - 1) })).toBeVisible();
  await expect(page.getByRole('option', { name: String(LAST_FULL_YEAR), exact: true })).toHaveCount(0);
});

test('old years have no amounts per person, and a plan or a preliminary year has a warning', async ({ page }) => {
  const preliminary = years.find(isPreliminaryYear);

  await open(page, `${COMPARE}?tahun=2015`);
  await expect(page.getByRole('status')).toContainText('Pada 2015');
  await expect(page.getByRole('table')).not.toContainText('Per penduduk');

  if (preliminary) {
    await choose(page.getByLabel('Tahun'), `${preliminary} (sementara)`);
    await expect(page.locator('.notice')).toContainText('masih sementara');
    await expect(page.getByRole('status')).toContainText(`Pada ${preliminary} (sementara)`);
  }

  await choose(page.getByLabel('Tahun'), `${LAST_FULL_YEAR + 1} (rencana)`);
  await expect(page.getByRole('status')).toContainText(`Dalam rencana ${LAST_FULL_YEAR + 1}`);
  await expect(page.locator('.notice')).toContainText('belum lengkap');
});

test('a region that does not load can be tried again', async ({ page }) => {
  await page.route('**/api/regions/35.78.json*', (route) => route.fulfill({ status: 500 }));
  await open(page, COMPARE);
  await expect(page.getByRole('alert')).toContainText('Data tidak dapat dimuat.');
  await expect(page.getByRole('table')).toHaveCount(0);

  await page.unroute('**/api/regions/35.78.json*');
  await page.getByRole('button', { name: 'Coba lagi' }).click();
  await expect(page.getByRole('table')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('numbers of an update that came after the page are not mixed with old ones', async ({ page }) => {
  await page.route('**/api/regions/35.78.json*', async (route) => {
    const response = await route.fetch();

    await route.fulfill({ response, json: { ...(await response.json()), updated: '2099-01-01' } });
  });
  await open(page, COMPARE);
  await expect(page.getByRole('alert')).toContainText('Ada data baru');
  await expect(page.getByRole('table')).toHaveCount(0);

  await page.unroute('**/api/regions/35.78.json*');
  await page.getByRole('button', { name: 'Muat ulang' }).click();
  await expect(page.getByRole('table')).toBeVisible();
});

test('the comparison fits on a phone', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await open(page, COMPARE);
  await expect(page.getByRole('table')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(PHONE.width);
});

test('the lists work with the keyboard and with a click of a screen reader', async ({ page }) => {
  await open(page, COMPARE);
  await checkSelect(page.locator('#year'), 'Tahun');

  await page.locator('#second').fill('tidak ada daerah ini');
  await expect(page.getByRole('option')).toHaveCount(0);
  await expect(page.locator('.picker-empty')).toBeVisible();
  await page.locator('#second').fill('kota ban');
  await expect(page.getByRole('listbox')).toHaveAccessibleName(/.+/);
  await page.keyboard.press('ArrowDown');

  const active = page.locator('.picker-option[data-highlighted]');
  const name = (await active.textContent()).trim();

  await page.keyboard.press('Enter');
  await expect(page.locator('#second')).toHaveValue(name);
});
