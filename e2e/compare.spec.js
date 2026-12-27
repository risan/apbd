import {
  doubtful,
  isPreliminaryYear,
  isProvince,
  LAST_FULL_YEAR,
  newestYearOf,
  regions,
  years,
} from '../src/lib/data.js';
import { expect, PHONE, test } from './fixtures.js';

const COMPARE = '/daerah/bandingkan/';
const BANDUNG = '32.73';

async function open(page, path) {
  await page.goto(path);
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
}

async function choose(page, id, name) {
  await page.locator(id).fill(name);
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

  await choose(page, '#second', 'Kota Medan');
  await expect(page).toHaveURL(`${COMPARE}?dengan=12.71`);
  await page.getByLabel('Tahun').selectOption('2024');
  await expect(page).toHaveURL(`${COMPARE}?dengan=12.71&tahun=2024`);

  // The same numbers as in the files of the regions.
  const shares = [one, other].map(({ years: all }) => percent(all[2024].staff_share));
  const staff = page.getByRole('row').filter({ hasText: 'Gaji dan tunjangan' }).getByRole('cell');

  await expect(staff.nth(0)).toContainText(shares[0]);
  await expect(staff.nth(1)).toContainText(shares[1]);
  await expect(page.getByRole('status')).toContainText(
    `Pada 2024, belanja pegawai adalah ${shares[0]} dari belanja Kota Bandung dan ${shares[1]} dari belanja Kota Medan.`,
  );

  const share = Math.abs(other.years[2024].spending_per_person / one.years[2024].spending_per_person - 1);

  await expect(page.getByRole('status')).toContainText(`sekitar ${percent(share)} lebih`);

  await choose(page, '#second', 'Kota Bandung');
  await expect(page.getByRole('status')).toHaveText('Pilih dua daerah yang berbeda.');
  await expect(page.getByRole('table')).toHaveCount(0);
});

test('provinces are compared with provinces, and a link opens the same view', async ({ page }) => {
  await open(page, `/en${COMPARE}?tingkat=provinsi&daerah=31&dengan=51&tahun=2024`);
  await expect(page.locator('#first')).toHaveValue('DKI Jakarta');
  await expect(page.locator('#second')).toHaveValue('Bali');
  await expect(page.getByLabel('Year')).toHaveValue('2024');
  await expect(page.locator('.notice')).toContainText('no budget of their own');

  await page.getByRole('button', { name: 'Cities and regencies' }).click();
  await expect(page.locator('#first')).toHaveValue('Kota Bandung');
  await expect(page.locator('.notice')).toHaveCount(0);
});

test('a year without good numbers is not compared, and the page says so', async ({ page }) => {
  const report = doubtful.find(
    ({ code, year, numbers }) =>
      year === LAST_FULL_YEAR &&
      numbers === 'actual' &&
      newestYearOf(code) &&
      !isProvince({ code }) &&
      code !== BANDUNG,
  );

  test.skip(!report, 'All reports of the last year look right.');

  const { name } = regions.find(({ code }) => code === report.code);

  await open(page, `${COMPARE}?dengan=${report.code}&tahun=${LAST_FULL_YEAR}`);
  await expect(page.locator('.notice').first()).toContainText(
    `Tidak ada angka ${LAST_FULL_YEAR} yang layak dipakai untuk ${name}`,
  );
  await expect(page.locator(`option[value="${LAST_FULL_YEAR}"]`)).toHaveCount(0);
});

test('old years have no amounts per person, and a plan or a preliminary year has a warning', async ({ page }) => {
  const preliminary = years.find(isPreliminaryYear);

  await open(page, `${COMPARE}?tahun=2015`);
  await expect(page.getByRole('status')).toContainText('Pada 2015');
  await expect(page.getByRole('table')).not.toContainText('Per penduduk');

  if (preliminary) {
    await page.getByLabel('Tahun').selectOption(String(preliminary));
    await expect(page.locator('.notice')).toContainText('masih sementara');
  }

  await page.getByLabel('Tahun').selectOption(String(LAST_FULL_YEAR + 1));
  await expect(page.getByRole('status')).toContainText(`Dalam rencana ${LAST_FULL_YEAR + 1}`);
  await expect(page.locator('.notice')).toContainText('belum lengkap');
});

test('a region that does not load can be tried again', async ({ page }) => {
  await page.route('**/api/regions/35.78.json', (route) => route.fulfill({ status: 500 }));
  await open(page, COMPARE);
  await expect(page.getByRole('alert')).toContainText('Data tidak dapat dimuat.');
  await expect(page.getByRole('table')).toHaveCount(0);

  await page.unroute('**/api/regions/35.78.json');
  await page.getByRole('button', { name: 'Coba lagi' }).click();
  await expect(page.getByRole('table')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('the comparison fits on a phone', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await open(page, COMPARE);
  await expect(page.getByRole('table')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(PHONE.width);
});
