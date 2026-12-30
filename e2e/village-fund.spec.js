import { expect, PHONE, test } from './fixtures.js';

const isWide = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);

test('the home page leads to the villages of a regency, and a search finds one', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Dana Desa 2026 setiap desa' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dana Desa 2026');
  await page.getByRole('link', { name: 'Kab. Aceh Selatan' }).click();
  await expect(page).toHaveTitle('Dana Desa 2026 Kab. Aceh Selatan · APBD');

  const villages = page.locator('.villages [data-village]:visible');
  const search = page.getByRole('searchbox', { name: 'Cari desa' });

  await search.fill('keude bakongan');
  await expect(villages).toHaveText(['Keude Bakongan620.552237.303-62%']);
  await expect(page.getByRole('rowgroup').filter({ hasText: 'Kecamatan Kluet Utara' })).toBeHidden();
  await search.fill('no such village');
  await expect(page.getByText('Tidak ada desa dengan nama itu.')).toBeVisible();

  await page.getByRole('link', { name: 'EN', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Village fund (Dana Desa) 2026, Kab. Aceh Selatan');
});

test('the pages of a region have a button, and a village without an amount has a dash', async ({ page }) => {
  await page.goto('/daerah/kab-lebak/');
  await page.getByRole('link', { name: 'Dana Desa 2026', exact: true }).click();
  await expect(page.locator('.villages [data-village]', { hasText: 'Kanekes' })).toHaveText('Kanekes–––');
  await expect(page.getByText('– berarti daftar tahun itu')).toBeVisible();

  await page.goto('/daerah/aceh/');
  await page.getByRole('link', { name: 'Dana Desa 2026', exact: true }).click();
  await expect(page).toHaveURL('/dana-desa/#aceh');

  // Jakarta has no villages.
  await page.goto('/daerah/dki-jakarta/');
  await expect(page.getByRole('link', { name: 'Dana Desa 2026', exact: true })).toHaveCount(0);
});

test('the pages fit on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: PHONE.height });

  for (const path of ['/dana-desa/', '/en/dana-desa/kab-aceh-utara/']) {
    await page.goto(path);
    expect(await isWide(page)).toBe(false);

    for (const table of await page.locator('.table-scroll').all()) {
      expect(await table.evaluate((box) => box.scrollWidth - box.clientWidth)).toBe(0);
    }
  }
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the villages are there, and the search box is not', async ({ page }) => {
    await page.goto('/dana-desa/kab-aceh-selatan/');

    await expect(page.getByRole('row', { name: /^Keude Bakongan/ })).toBeVisible();
    await expect(page.getByRole('searchbox')).toBeHidden();
  });
});
