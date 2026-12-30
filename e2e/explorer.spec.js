import {
  doubtful,
  isPreliminaryYear,
  isProvince,
  LAST_FULL_YEAR,
  newestYearOf,
  regions,
  years,
} from '../src/lib/data.js';
import { choose, expect, PHONE, test } from './fixtures.js';

// Before the scripts start, a choice does nothing.
async function open(page, path) {
  await page.goto(path);
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
}

test('the list ranks the regions, and a search finds one', async ({ page }) => {
  await open(page, '/');

  const rows = page.locator('.region-list > li');

  await expect(rows).toHaveCount(508);
  await page.getByRole('searchbox').fill('bandung jawa barat');
  await expect(rows).toHaveCount(3);
  await rows.filter({ hasText: 'Kota Bandung' }).getByRole('button').click();
  await expect(page).toHaveURL(/daerah=32\.73/);
  await page.getByRole('link', { name: 'Rincian Kota Bandung' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`APBD ${newestYearOf('32.73')} Kota Bandung`);
  await expect(page).toHaveTitle(`APBD ${newestYearOf('32.73')} Kota Bandung · APBD`);
  await page.getByRole('link', { name: 'EN', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`APBD ${newestYearOf('32.73')} of Kota Bandung`);
});

test('another year loads its own numbers, and hides what it does not have', async ({ page }) => {
  await open(page, '/?lihat=person');
  await expect(page.getByRole('button', { name: 'Per penduduk' })).toHaveAttribute('aria-pressed', 'true');

  await choose(page.getByLabel('Tahun'), '2015');
  await expect(page.locator('.map-legend')).toContainText('Belanja pegawai, bagian dari belanja, 2015');
  await expect(page.getByRole('button', { name: 'Per penduduk' })).toHaveCount(0);
  await expect(page).toHaveURL('/?tahun=2015');
});

test('a link opens the same view', async ({ page }) => {
  await open(page, '/en/?tahun=2019&tingkat=provinsi&lihat=own&daerah=32');

  await expect(page.locator('.region-list > li')).toHaveCount(38);
  await expect(page.locator('.map-legend')).toContainText('Own income, share of income, 2019');
  await expect(page.locator('.is-selected')).toContainText('Jawa Barat');
});

test('a year that does not load can be tried again', async ({ page }) => {
  await page.route('**/api/years/2019.json', (route) => route.fulfill({ status: 500 }));
  await open(page, '/?tahun=2019');
  await expect(page.getByRole('alert')).toContainText('Data tidak dapat dimuat.');

  await page.unroute('**/api/years/2019.json');
  await page.getByRole('button', { name: 'Coba lagi' }).click();
  await expect(page.locator('.map-legend')).toContainText('2019');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a year that fails never shows the numbers of another year', async ({ page }) => {
  await page.route('**/api/years/2019.json', (route) => route.fulfill({ status: 500 }));
  await open(page, '/');
  await expect(page.locator('.region-list > li')).toHaveCount(508);

  await choose(page.getByLabel('Tahun'), '2019');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('.region-list')).toHaveCount(0);
  await expect(page.locator('.map-legend')).not.toContainText(String(LAST_FULL_YEAR));

  // Other borders load well, but the year is still not here.
  await page.getByRole('button', { name: 'Provinsi', exact: true }).click();
  await expect(page).toHaveURL(/tingkat=provinsi/);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('.region-list')).toHaveCount(0);

  await choose(page.getByLabel('Tahun'), String(LAST_FULL_YEAR));
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('.region-list > li')).toHaveCount(38);
});

test('a slow year that fails late does not touch the year after it', async ({ page }) => {
  let fail;
  const held = new Promise((resolve) => {
    fail = resolve;
  });

  await page.route('**/api/years/2019.json', async (route) => {
    await held;
    await route.fulfill({ status: 500 });
  });
  await open(page, '/');
  await choose(page.getByLabel('Tahun'), '2019');
  await expect(page.locator('.region-list')).toHaveAttribute('aria-busy', 'true');
  await choose(page.getByLabel('Tahun'), '2015');
  await expect(page.locator('.map-legend')).toContainText('2015');

  const late = page.waitForResponse('**/api/years/2019.json');

  fail();
  await late;
  await expect(page.locator('.region-list')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('.map-legend')).toContainText('2015');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('the lowest first stays in the link and in the other language', async ({ page }) => {
  await open(page, '/?lihat=own');

  const first = page.locator('.region-list > li').first();
  const highest = await first.locator('span').nth(1).textContent();

  await page.getByRole('button', { name: 'Terendah' }).click();
  await expect(page).toHaveURL(/urutan=low/);
  await expect(first).not.toContainText(highest);

  const lowest = await first.locator('span').nth(1).textContent();

  await page.getByRole('link', { name: 'EN', exact: true }).click();
  await expect(page).toHaveURL(/\/en\/\?.*urutan=low/);
  await expect(first).toContainText(lowest);
});

test('a choice can go away while the search finds nothing', async ({ page }) => {
  const errors = [];

  page.on('pageerror', (error) => errors.push(error.message));
  await open(page, '/?daerah=32.04');
  await page.getByRole('searchbox').fill('xyz');
  await expect(page.getByRole('status')).toBeVisible();
  await page.getByRole('button', { name: 'Provinsi', exact: true }).click();
  await expect(page).not.toHaveURL(/daerah=/);
  expect(errors).toEqual([]);
});

test('a link to an old year scrolls to its region', async ({ page }) => {
  await open(page, '/?tahun=2015&daerah=32.04');
  await expect(page.locator('.map-legend')).toContainText('2015');
  await expect(page.locator('.is-selected')).toBeInViewport();
});

// A tap on Kalimantan, when its borders are there.
async function tapMap(page) {
  await expect(async () => {
    await page.locator('.map-canvas canvas').click({ position: { x: 150, y: 216 }, timeout: 1000 });
    await expect(page.locator('.is-selected')).toContainText('Kalimantan', { timeout: 1000 });
  }).toPass();
}

test('on a phone, a link to a region shows the map, and a tap on the map shows the region', async ({ page }) => {
  await page.setViewportSize(PHONE);

  for (const path of ['/?daerah=32.03', '/?daerah=32.03&tahun=2015']) {
    await open(page, path);
    await expect(page.locator('.is-selected')).toContainText('Kab. Cianjur');
    await expect(page.locator('.region-list')).toHaveAttribute('aria-busy', 'false');
    await expect(page.locator('.map-card')).toBeInViewport();
  }

  await tapMap(page);
  await expect(page.locator('.is-selected')).toBeInViewport();
});

test('on a phone, a tap on the map waits for the numbers of its year', async ({ page }) => {
  let release;
  const held = new Promise((resolve) => {
    release = resolve;
  });

  await page.route('**/api/years/2015.json', async (route) => {
    await held;
    await route.continue();
  });
  await page.setViewportSize(PHONE);
  await open(page, '/');

  const year = page.getByLabel('Tahun');
  const first = await year.innerText();

  await choose(year, '2015');
  await tapMap(page);
  await expect(page.locator('.map-card')).toBeInViewport();

  // Back to the year that is here already.
  await choose(year, first);
  await expect(page.locator('.is-selected')).toBeInViewport();

  await page.evaluate(() => window.scrollTo(0, 0));
  await choose(year, '2015');
  await page.locator('.map-canvas canvas').click({ position: { x: 150, y: 216 } });
  await expect(page.locator('.map-card')).toBeInViewport();
  release();
  await expect(page.locator('.region-list')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('.is-selected')).toBeInViewport();
});

test('on a phone, a region that the reader opens in the list shows its details', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await open(page, '/');

  // The last row above the menu.
  const row = page.locator('.region-list > li').nth(9);

  await row.evaluate((item) => window.scrollBy(0, item.getBoundingClientRect().bottom - window.innerHeight + 60));
  await row.getByRole('button').click();
  await expect
    .poll(async () => {
      const link = await row.getByRole('link').boundingBox();

      return link.y + link.height;
    })
    .toBeLessThan(PHONE.height - 60);
});

test('no page is wider than a phone', async ({ page }) => {
  await page.setViewportSize(PHONE);

  for (const path of [
    '/',
    '/daerah/',
    '/daerah/kab-pangkajene-dan-kepulauan/',
    '/daerah/dki-jakarta/',
    '/download/',
    '/sources/',
  ]) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(PHONE.width);
  }
});

test('a report that looks wrong has no numbers, and the page of the region says why', async ({ page }) => {
  const report = doubtful.find(
    ({ code, year, numbers }) => year === LAST_FULL_YEAR && numbers === 'actual' && newestYearOf(code),
  );

  test.skip(!report, 'All reports of the last year look right.');

  const region = regions.find(({ code }) => code === report.code);
  const { code, name } = region;

  await open(page, `/?${isProvince(region) ? 'tingkat=provinsi&' : ''}daerah=${code}`);
  await expect(page.locator('.is-selected')).toContainText('Tidak ada data yang layak dipakai');

  await page.getByRole('link', { name: `Rincian ${name}` }).click();
  await expect(page.locator('.notice').first()).toContainText(`Laporan ${LAST_FULL_YEAR} daerah ini`);
  await expect(page.locator('.lede')).toContainText(`Pada ${newestYearOf(code)}`);
  await expect(page).toHaveTitle(`APBD ${newestYearOf(code)} ${name} · APBD`);
  await expect(page.locator('.history tr', { hasText: new RegExp(`^\\s*${LAST_FULL_YEAR}`) })).toContainText(
    'Tidak ada data yang layak dipakai',
  );
  await page.locator('.notice').first().getByRole('link').click();
  await expect(page.locator('#laporan')).toBeInViewport();
});

test('the map says when a year is preliminary', async ({ page }) => {
  const year = years.find(isPreliminaryYear);

  test.skip(!year, 'No year is preliminary.');
  await open(page, '/?tahun=2019');
  await expect(page.locator('.notice')).toHaveCount(0);

  await choose(page.getByLabel('Tahun'), String(year));
  await expect(page.locator('.map-legend')).toContainText(`${year} (sementara)`);
  await expect(page.locator('.notice')).toContainText(`Angka ${year} tampak masih sementara`);
});

test('the limit on staff pay is there only since its law, and not when the year fails', async ({ page }) => {
  await page.route('**/api/years/2021.json', (route) => route.fulfill({ status: 500 }));
  await open(page, '/?tahun=2024');
  await expect(page.locator('.map-panel')).toContainText('batas 30%');

  await choose(page.getByLabel('Tahun'), '2021');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('.map-panel')).not.toContainText('batas 30%');

  await page.unroute('**/api/years/2021.json');
  await page.getByRole('button', { name: 'Coba lagi' }).click();
  await expect(page.locator('.region-list > li')).toHaveCount(508);
  await expect(page.locator('.map-panel')).not.toContainText('batas 30%');
});

test('a base map that never answers does not keep the map empty', async ({ page }) => {
  await page.route('https://tiles.openfreemap.org/**', () => {});
  await page.goto('/');
  await expect(page.locator('.maplibregl-canvas')).toBeVisible({ timeout: 8000 });
});
