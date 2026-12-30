import { regions } from '../src/lib/data.js';
import { fundAreas, villages } from '../src/lib/village-fund.js';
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

// The longest name of a region, and the longest word in the name of a village, which cannot break at a space.
const longest = (items, length) => items.reduce((found, item) => (length(item) > length(found) ? item : found));
const withPage = regions.filter(({ code }) => code.includes('.') && fundAreas.has(code));
const words = villages.flatMap(({ code, name }) => name.split(' ').map((word) => ({ code, word })));
const { code: codeOfLongWord } = longest(words, ({ word }) => word.length);
const regionOfLongWord = regions.find(({ code }) => code === codeOfLongWord.slice(0, 5));
const LONG = [longest(withPage, ({ name }) => name.length), regionOfLongWord].map(({ slug }) => slug);

test('the pages fit on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: PHONE.height });

  const paths = ['', ...LONG, 'kab-purworejo', 'kab-bolaang-mongondow-selatan'].flatMap((slug) =>
    ['', '/en'].map((locale) => `${locale}/dana-desa/${slug}${slug && '/'}`),
  );

  for (const path of paths) {
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    expect(await isWide(page), path).toBe(false);

    for (const box of await page.locator('.table-scroll, .actions .btn').all()) {
      expect(await box.evaluate((element) => element.scrollWidth - element.clientWidth), path).toBeLessThanOrEqual(0);
    }
  }
});

test('two villages with one name show their codes, and a search finds one by its code', async ({ page }) => {
  for (const [slug, name, codes] of [
    ['kab-minahasa', 'Tounelet Satu', ['71.02.11.2003', '71.02.11.2018']],
    ['kab-paniai', 'Kogekotu', ['94.03.01.2011', '94.03.01.2018']],
  ]) {
    await page.goto(`/dana-desa/${slug}/`);

    const rows = page.locator('.villages [data-village]:visible');
    const search = page.getByRole('searchbox', { name: 'Cari desa' });

    await search.fill(name);
    await expect(rows.locator('th')).toHaveText(codes.map((code) => `${name} ${code}`));
    await search.fill(codes[1]);
    await expect(rows).toHaveCount(1);
  }
});

test('the totals have all their digits, and a region says how many villages get none', async ({ page }) => {
  await page.goto('/dana-desa/kab-lebak/');
  await expect(page.locator('.lede')).toContainText('339 desa di Kab. Lebak');
  await expect(page.locator('.lede')).toContainText('Desa di Kab. Lebak yang tidak mendapatnya: 1.');
  await expect(page.locator('.notice')).toContainText('58,03% pagu setiap desa, seluruhnya Rp34,57 triliun');
  await expect(page.locator('.notice')).toContainText('Rp60,57 triliun');

  await page.goto('/en/dana-desa/');
  await expect(page.locator('.split')).toContainText('Rp60.57 trillion');
  await expect(page.locator('.split')).toContainText('Rp34.57 trillion');
});

test('the download says what its two columns are', async ({ page }) => {
  for (const [path, text, link, method] of [
    ['/download/', 'Kolom 2026 hanya berisi Dana Desa reguler', 'Sumber dan metode', '/sources/#dana-desa'],
    [
      '/en/download/',
      'The column of 2026 has only the regular Dana Desa',
      'Sources and method',
      '/en/sources/#dana-desa',
    ],
  ]) {
    await page.goto(path);

    const card = page.locator('.archive-card', { hasText: 'village-fund.csv' });

    await expect(card).toContainText(text);
    await expect(card.getByRole('link', { name: link })).toHaveAttribute('href', method);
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
